package com.planora.bugassistant.service;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParseResult;
import com.github.javaparser.ParserConfiguration;
import com.github.javaparser.ast.CompilationUnit;
import com.planora.bugassistant.dto.ParseFailureEntry;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityScanResult;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component
public class SecurityCodeScanner {

    public static final String SCANNER_VERSION = "sec-rules-v1.0.0";
    private static final int MAX_UNSUPPORTED_FILES = 20;

    private static final Set<String> CODE_EXTENSIONS = Set.of(".java", ".ts", ".tsx", ".js", ".jsx");
    private static final Set<String> CONFIG_EXTENSIONS = Set.of(".properties", ".yml", ".yaml");
    private static final Set<String> UNSUPPORTED_CODE_EXTENSIONS = Set.of(
            ".py", ".go", ".rb", ".php", ".cs", ".rs", ".kt", ".kts", ".scala", ".sh", ".bash", ".swift", ".c", ".cpp"
    );
    private static final Set<String> ENV_TEMPLATE_NAMES = Set.of(
            ".env.example", ".env.sample", ".env.template", ".env.dist"
    );
    private static final Set<String> PLACEHOLDER_KEYWORDS = Set.of(
            "example", "sample", "dummy", "placeholder", "changeme", "change-me", "change_me",
            "replace-me", "replace_me", "your-", "your_", "todo", "xxx", "fake", "mock"
    );

    private static final Pattern KNOWN_TOKEN_PATTERN = Pattern.compile(
            "(?<![A-Za-z0-9_])(sk-[A-Za-z0-9]{16,}|sk_live_[A-Za-z0-9]{12,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})(?![A-Za-z0-9_])"
    );
    private static final Pattern CODE_SECRET_ASSIGN_PATTERN = Pattern.compile(
            "(?i)\\b(?:api_?key|secret_?key|access_?token|auth_?token|private_?key|jwt_?secret|client_?secret|db_?password|passwd|password)\\b\\s*[:=]\\s*(['\"])([^'\"]{6,})\\1"
    );
    private static final Pattern CONFIG_SECRET_PATTERN = Pattern.compile(
            "(?i)^\\s*([A-Za-z0-9._-]*(?:password|passwd|secret|token|api[-_.]?key|private[-_.]?key|client[-_.]?secret)[A-Za-z0-9._-]*)\\s*[:=]\\s*(.+?)\\s*$"
    );
    private static final Pattern ENV_SENSITIVE_LINE_PATTERN = Pattern.compile(
            "^\\s*(?:export\\s+)?([A-Za-z_][A-Za-z0-9_]*)\\s*=\\s*(.*?)\\s*$"
    );
    private static final Pattern SQLI_CONCAT_PATTERN = Pattern.compile(
            "(?i)(?:['\"`]\\s*(?:SELECT\\b.+?\\bFROM|INSERT\\s+INTO|UPDATE\\b.+?\\bSET|DELETE\\s+FROM)\\b[^'\"`]*['\"`]\\s*\\+|`[^`]*\\b(?:SELECT\\b.+?\\bFROM|INSERT\\s+INTO|UPDATE\\b.+?\\bSET|DELETE\\s+FROM)\\b[^`]*\\$\\{[^}]+\\})"
    );
    private static final Pattern TLS_JS_PATTERN = Pattern.compile(
            "(?:rejectUnauthorized\\s*:\\s*false|NODE_TLS_REJECT_UNAUTHORIZED\\s*=\\s*['\"]?0['\"]?)"
    );
    private static final Pattern TLS_JAVA_PATTERN = Pattern.compile(
            "(?:NoopHostnameVerifier|SSLContext\\.getInstance\\s*\\(\\s*\"SSL\"\\s*\\)|checkServerTrusted\\s*\\([^)]*\\)\\s*\\{\\s*\\})"
    );
    private static final Pattern CORS_WILDCARD_PATTERN = Pattern.compile(
            "(?:@CrossOrigin\\s*\\([^)]*origins\\s*=\\s*\"\\*\"|\\.allowedOrigins\\s*\\(\\s*\"\\*\"\\s*\\)|\\.allowedOriginPatterns\\s*\\(\\s*\"\\*\"\\s*\\)|origin\\s*:\\s*['\"]\\*['\"]|Access-Control-Allow-Origin['\"]?\\s*[:,]\\s*['\"]\\*['\"])"
    );
    private static final Pattern DEBUG_CONFIG_PATTERN = Pattern.compile(
            "(?i)^\\s*(?:debug\\s*[:=]\\s*true|NODE_ENV\\s*=\\s*development|server\\.error\\.include-stacktrace\\s*[:=]\\s*always|server\\.error\\.include-message\\s*[:=]\\s*always|logging\\.level\\.root\\s*[:=]\\s*(?:DEBUG|TRACE)|spring\\.jpa\\.show-sql\\s*[:=]\\s*true|management\\.endpoints\\.web\\.exposure\\.include\\s*[:=]\\s*\\*)\\s*$"
    );
    private static final Pattern WEAK_CRYPTO_PATTERN = Pattern.compile(
            "(?:MessageDigest\\.getInstance\\s*\\(\\s*\"(?:MD5|SHA-1|SHA1)\"\\s*\\)|Cipher\\.getInstance\\s*\\(\\s*\"(?:DES|DESede|RC4|AES/ECB)[^\"]*\"\\s*\\)|crypto\\.createHash\\s*\\(\\s*['\"](?:md5|sha1)['\"]\\s*\\)|crypto\\.createCipheriv\\s*\\(\\s*['\"](?:des|rc4|aes-128-ecb)[^'\"]*['\"])"
    );
    private static final Pattern UNSAFE_HTML_PATTERN = Pattern.compile(
            "(?:dangerouslySetInnerHTML|\\.innerHTML\\s*=|\\.outerHTML\\s*=|document\\.write\\s*\\(|\\beval\\s*\\(|new\\s+Function\\s*\\()"
    );

    private final JavaParser javaParser = new JavaParser(
            new ParserConfiguration().setLanguageLevel(ParserConfiguration.LanguageLevel.JAVA_21)
    );

    public boolean isSupportedConfigOrEnvFile(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        String name = fileName(lower);
        if (isTestOrFixturePath(lower)) {
            return false;
        }
        if (isEnvFile(name)) {
            return true;
        }
        for (String ext : CONFIG_EXTENSIONS) {
            if (lower.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    public SecurityScanResult scan(
            String commitSha,
            List<RepositoryFileEntry> files,
            Map<String, String> fileContents,
            boolean treeTruncated,
            boolean contentReadsIncomplete,
            RepositoryMetricsAnalyzer metricsAnalyzer
    ) {
        List<String> eligibleFiles = new ArrayList<>();
        List<String> unsupportedFiles = new ArrayList<>();
        int totalUnsupportedCount = 0;

        for (RepositoryFileEntry file : files) {
            String path = file.path();
            String lower = path.toLowerCase(Locale.ROOT);
            if (metricsAnalyzer.isTestFile(path) || isTestOrFixturePath(lower)) {
                continue;
            }
            if (isSupportedCodeFile(lower) || isSupportedConfigOrEnvFile(path)) {
                eligibleFiles.add(path);
            } else if (isUnsupportedCodeFile(lower)) {
                totalUnsupportedCount++;
                if (unsupportedFiles.size() < MAX_UNSUPPORTED_FILES) {
                    unsupportedFiles.add(path);
                }
            }
        }

        if (eligibleFiles.isEmpty()) {
            String status = treeTruncated ? "PARTIAL" : "NOT_MEASURED";
            String note = totalUnsupportedCount > 0
                    ? "No supported Java, TypeScript, JavaScript, or config files found. "
                            + totalUnsupportedCount + " unsupported file(s) were skipped."
                    : "No eligible source or configuration files found for security scanning.";
            return new SecurityScanResult(
                    status,
                    note,
                    commitSha,
                    0,
                    0,
                    0,
                    emptySeverityCounts(),
                    List.copyOf(unsupportedFiles),
                    List.of(),
                    List.of()
            );
        }

        int scannedFiles = 0;
        List<ParseFailureEntry> skippedOrFailed = new ArrayList<>();
        List<SecurityFinding> findings = new ArrayList<>();

        for (String path : eligibleFiles) {
            String content = fileContents.get(path);
            if (content == null) {
                skippedOrFailed.add(new ParseFailureEntry(path, "File skipped or unreadable within snapshot limits."));
                continue;
            }

            String lower = path.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".java")) {
                ParseResult<CompilationUnit> parsed = javaParser.parse(content);
                if (!parsed.isSuccessful()) {
                    String reason = parsed.getProblems().isEmpty()
                            ? "Java syntax parse error"
                            : parsed.getProblems().get(0).getMessage();
                    skippedOrFailed.add(new ParseFailureEntry(path, reason));
                    continue;
                }
            }

            scannedFiles++;
            scanFile(path, content, findings);
        }

        findings.sort(Comparator
                .comparing((SecurityFinding f) -> severityRank(f.severity()))
                .thenComparing(SecurityFinding::filePath)
                .thenComparingInt(SecurityFinding::startLine));

        Map<String, Integer> severityCounts = emptySeverityCounts();
        for (SecurityFinding finding : findings) {
            severityCounts.merge(finding.severity(), 1, Integer::sum);
        }

        boolean partial = treeTruncated || contentReadsIncomplete || !skippedOrFailed.isEmpty();
        String status = scannedFiles == 0 ? "NOT_MEASURED" : (partial ? "PARTIAL" : "MEASURED");
        String note = buildNote(scannedFiles, eligibleFiles.size(), findings.size(), totalUnsupportedCount, skippedOrFailed.size());

        return new SecurityScanResult(
                status,
                note,
                commitSha,
                scannedFiles,
                eligibleFiles.size(),
                findings.size(),
                severityCounts,
                List.copyOf(unsupportedFiles),
                List.copyOf(skippedOrFailed),
                List.copyOf(findings)
        );
    }

    private void scanFile(String path, String content, List<SecurityFinding> findings) {
        String lower = path.toLowerCase(Locale.ROOT);
        String name = fileName(lower);
        String[] rawLines = content.split("\\R", -1);

        if (isEnvFile(name)) {
            scanEnvFile(path, name, rawLines, findings);
            return;
        }

        if (isConfigFile(lower)) {
            scanConfigFile(path, lower, rawLines, findings);
            return;
        }

        boolean isJava = lower.endsWith(".java");
        String[] scanLines = stripCommentsPreservingLineNumbers(content).split("\\R", -1);

        for (int i = 0; i < scanLines.length; i++) {
            int lineNum = i + 1;
            String line = scanLines[i];
            if (line.isBlank()) {
                continue;
            }

            checkKnownTokens(path, lineNum, line, findings);
            checkCodeSecretAssignment(path, lineNum, line, findings);
            checkSqlInjection(path, lineNum, line, findings);
            checkTls(path, lineNum, line, isJava, findings);
            checkCors(path, lineNum, line, findings);
            checkWeakCrypto(path, lineNum, line, findings);
            if (!isJava) {
                checkUnsafeHtml(path, lineNum, line, findings);
            }
        }
    }

    private void scanEnvFile(String path, String name, String[] lines, List<SecurityFinding> findings) {
        if (ENV_TEMPLATE_NAMES.contains(name)) {
            return;
        }
        for (int i = 0; i < lines.length; i++) {
            int lineNum = i + 1;
            String line = lines[i];
            String trimmed = line.trim();
            if (trimmed.isEmpty() || trimmed.startsWith("#")) {
                continue;
            }
            if (name.endsWith(".production") && DEBUG_CONFIG_PATTERN.matcher(trimmed).matches()) {
                findings.add(new SecurityFinding(
                        "SEC-DEBUG-001",
                        "Debug Mode in Production",
                        "MEDIUM",
                        "MEDIUM",
                        path,
                        lineNum,
                        lineNum,
                        trimmed,
                        "Potential debug or development setting enabled in production environment file; requires review.",
                        "Disable debug flags and set NODE_ENV=production in production environment configurations."
                ));
            }
            Matcher envMatcher = ENV_SENSITIVE_LINE_PATTERN.matcher(line);
            if (!envMatcher.matches()) {
                continue;
            }
            String key = envMatcher.group(1);
            String val = unquote(envMatcher.group(2));
            if (isSensitiveKeyName(key) && !isPlaceholderValue(val)) {
                findings.add(new SecurityFinding(
                        "SEC-ENV-001",
                        "Committed Environment File",
                        "HIGH",
                        "HIGH",
                        path,
                        lineNum,
                        lineNum,
                        key + "=" + maskValue(val),
                        "Potential sensitive credential committed in an environment file; heuristic finding requiring review.",
                        "Remove committed .env files from version control, rotate exposed credentials, and use .env.example with placeholders."
                ));
            }
        }
    }

    private void scanConfigFile(String path, String lower, String[] lines, List<SecurityFinding> findings) {
        boolean isProdOrDefault = !lower.contains("dev") && !lower.contains("local") && !lower.contains("test");
        for (int i = 0; i < lines.length; i++) {
            int lineNum = i + 1;
            String line = lines[i];
            String trimmed = line.trim();
            if (trimmed.isEmpty() || trimmed.startsWith("#")) {
                continue;
            }

            checkKnownTokens(path, lineNum, line, findings);

            Matcher secretMatcher = CONFIG_SECRET_PATTERN.matcher(line);
            if (secretMatcher.matches()) {
                String key = secretMatcher.group(1);
                String val = unquote(secretMatcher.group(2));
                if (!isPlaceholderValue(val)) {
                    findings.add(new SecurityFinding(
                            "SEC-SECRET-001",
                            "Hardcoded Secrets",
                            "HIGH",
                            "MEDIUM",
                            path,
                            lineNum,
                            lineNum,
                            key + "=" + maskValue(val),
                            "Potential hardcoded credential or secret in configuration file; heuristic finding requiring review.",
                            "Inject secrets via environment variables or a secrets manager instead of storing literal values in configuration files."
                    ));
                }
            }

            if (isProdOrDefault && DEBUG_CONFIG_PATTERN.matcher(trimmed).matches()) {
                findings.add(new SecurityFinding(
                        "SEC-DEBUG-001",
                        "Debug Mode in Production",
                        "MEDIUM",
                        "MEDIUM",
                        path,
                        lineNum,
                        lineNum,
                        maskKnownTokens(trimmed),
                        "Potential debug or verbose error setting enabled in non-dev configuration; requires review.",
                        "Disable debug logging, stack trace exposure, and wildcard actuator endpoints in production profiles."
                ));
            }
        }
    }

    private void checkKnownTokens(String path, int lineNum, String line, List<SecurityFinding> findings) {
        Matcher m = KNOWN_TOKEN_PATTERN.matcher(line);
        if (m.find()) {
            String token = m.group(1);
            if (!isPlaceholderValue(token)) {
                findings.add(new SecurityFinding(
                        "SEC-SECRET-001",
                        "Hardcoded Secrets",
                        "CRITICAL",
                        "HIGH",
                        path,
                        lineNum,
                        lineNum,
                        sanitizeLine(line),
                        "Potential hardcoded API key or access token matching a known provider prefix; requires review.",
                        "Revoke and rotate the exposed token immediately and load credentials from environment variables or a secret store."
                ));
            }
        }
    }

    private void checkCodeSecretAssignment(String path, int lineNum, String line, List<SecurityFinding> findings) {
        if (KNOWN_TOKEN_PATTERN.matcher(line).find()) {
            return; // Already reported with higher confidence above.
        }
        Matcher m = CODE_SECRET_ASSIGN_PATTERN.matcher(line);
        if (m.find()) {
            String val = m.group(2);
            if (!isPlaceholderValue(val)) {
                findings.add(new SecurityFinding(
                        "SEC-SECRET-001",
                        "Hardcoded Secrets",
                        "HIGH",
                        "MEDIUM",
                        path,
                        lineNum,
                        lineNum,
                        sanitizeLine(line),
                        "Potential hardcoded password, key, or token literal in source code; heuristic finding requiring review.",
                        "Move sensitive values out of source code into environment variables or a managed secret vault."
                ));
            }
        }
    }

    private void checkSqlInjection(String path, int lineNum, String line, List<SecurityFinding> findings) {
        if (SQLI_CONCAT_PATTERN.matcher(line).find()) {
            findings.add(new SecurityFinding(
                    "SEC-SQLI-001",
                    "SQL Injection",
                    "HIGH",
                    "MEDIUM",
                    path,
                    lineNum,
                    lineNum,
                    sanitizeLine(line),
                    "Potential SQL injection via dynamic string concatenation or template interpolation in a SQL query; requires review.",
                    "Use parameterized queries / prepared statements (e.g., JdbcTemplate bind parameters or ORM query builders) instead of concatenating input."
            ));
        }
    }

    private void checkTls(String path, int lineNum, String line, boolean isJava, List<SecurityFinding> findings) {
        boolean matched = isJava
                ? TLS_JAVA_PATTERN.matcher(line).find()
                : TLS_JS_PATTERN.matcher(line).find();
        if (matched) {
            findings.add(new SecurityFinding(
                    "SEC-TLS-001",
                    "Insecure TLS",
                    "CRITICAL",
                    "HIGH",
                    path,
                    lineNum,
                    lineNum,
                    sanitizeLine(line),
                    "Potential disabled or bypassed TLS certificate validation, exposing connections to man-in-the-middle attacks; requires review.",
                    "Remove certificate validation overrides and use standard TLS verification with trusted CA certificates."
            ));
        }
    }

    private void checkCors(String path, int lineNum, String line, List<SecurityFinding> findings) {
        if (CORS_WILDCARD_PATTERN.matcher(line).find()) {
            findings.add(new SecurityFinding(
                    "SEC-CORS-001",
                    "Unsafe CORS",
                    "MEDIUM",
                    "MEDIUM",
                    path,
                    lineNum,
                    lineNum,
                    sanitizeLine(line),
                    "Potential wildcard ('*') CORS origin configuration that may allow untrusted origins; requires review.",
                    "Restrict allowed CORS origins to explicit trusted domains, especially when credentials or auth headers are used."
            ));
        }
    }

    private void checkWeakCrypto(String path, int lineNum, String line, List<SecurityFinding> findings) {
        if (WEAK_CRYPTO_PATTERN.matcher(line).find()) {
            findings.add(new SecurityFinding(
                    "SEC-CRYPTO-001",
                    "Weak Cryptography",
                    "MEDIUM",
                    "MEDIUM",
                    path,
                    lineNum,
                    lineNum,
                    sanitizeLine(line),
                    "Potential use of a weak or broken cryptographic algorithm (MD5, SHA-1, DES, RC4, or ECB mode); requires review.",
                    "Use modern algorithms such as SHA-256/SHA-3 for hashing, bcrypt/Argon2 for passwords, and AES-GCM for encryption."
            ));
        }
    }

    private void checkUnsafeHtml(String path, int lineNum, String line, List<SecurityFinding> findings) {
        if (UNSAFE_HTML_PATTERN.matcher(line).find()) {
            findings.add(new SecurityFinding(
                    "SEC-XSS-001",
                    "Unsafe HTML Rendering",
                    "MEDIUM",
                    "MEDIUM",
                    path,
                    lineNum,
                    lineNum,
                    sanitizeLine(line),
                    "Potential cross-site scripting (XSS) sink via unescaped HTML injection or dynamic code evaluation; requires review.",
                    "Avoid dangerouslySetInnerHTML, innerHTML, document.write, and eval; sanitize untrusted HTML with DOMPurify if HTML rendering is required."
            ));
        }
    }

    static String maskValue(String value) {
        if (value == null || value.isBlank()) {
            return "****";
        }
        String trimmed = value.trim();
        if (trimmed.length() <= 6) {
            return "****";
        }
        return trimmed.substring(0, 3) + "****";
    }

    static String maskKnownTokens(String line) {
        Matcher m = KNOWN_TOKEN_PATTERN.matcher(line);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            m.appendReplacement(sb, Matcher.quoteReplacement(maskValue(m.group(1))));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    static String sanitizeLine(String line) {
        String masked = maskKnownTokens(line.trim());
        Matcher assign = CODE_SECRET_ASSIGN_PATTERN.matcher(masked);
        if (assign.find()) {
            String replacement = assign.group(0).replace(assign.group(2), maskValue(assign.group(2)));
            masked = masked.substring(0, assign.start()) + replacement + masked.substring(assign.end());
        }
        return masked.length() > 160 ? masked.substring(0, 157) + "..." : masked;
    }

    static boolean isPlaceholderValue(String value) {
        if (value == null || value.isBlank()) {
            return true;
        }
        String trimmed = value.trim();
        if (trimmed.startsWith("${") || trimmed.startsWith("{{")
                || (trimmed.startsWith("<") && trimmed.endsWith(">"))
                || trimmed.startsWith("process.env.")
                || trimmed.startsWith("import.meta.env.")
                || trimmed.startsWith("System.getenv(")) {
            return true;
        }
        if (trimmed.length() < 6) {
            return true;
        }
        String lower = trimmed.toLowerCase(Locale.ROOT);
        for (String keyword : PLACEHOLDER_KEYWORDS) {
            if (lower.contains(keyword)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isSensitiveKeyName(String key) {
        String upper = key.toUpperCase(Locale.ROOT);
        return upper.contains("KEY")
                || upper.contains("SECRET")
                || upper.contains("TOKEN")
                || upper.contains("PASSWORD")
                || upper.contains("PASSWD")
                || upper.contains("PWD")
                || upper.contains("CREDENTIAL")
                || upper.contains("DATABASE_URL");
    }

    private static String unquote(String raw) {
        if (raw == null) {
            return "";
        }
        String trimmed = raw.trim();
        if ((trimmed.startsWith("\"") && trimmed.endsWith("\""))
                || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
            return trimmed.length() >= 2 ? trimmed.substring(1, trimmed.length() - 1) : "";
        }
        return trimmed;
    }

    /**
     * Replaces block/line comments with spaces while preserving newline characters so 1-based line numbers remain exact.
     */
    static String stripCommentsPreservingLineNumbers(String source) {
        StringBuilder out = new StringBuilder(source.length());
        int n = source.length();
        boolean inLineComment = false;
        boolean inBlockComment = false;
        char quote = 0;

        for (int i = 0; i < n; i++) {
            char c = source.charAt(i);
            char next = i + 1 < n ? source.charAt(i + 1) : '\0';

            if (inLineComment) {
                if (c == '\n') {
                    inLineComment = false;
                    out.append('\n');
                }
                continue;
            }
            if (inBlockComment) {
                if (c == '*' && next == '/') {
                    inBlockComment = false;
                    i++;
                } else if (c == '\n') {
                    out.append('\n');
                }
                continue;
            }
            if (quote != 0) {
                out.append(c);
                if (c == '\\' && i + 1 < n) {
                    out.append(source.charAt(++i));
                } else if (c == quote) {
                    quote = 0;
                }
                continue;
            }
            if (c == '/' && next == '/') {
                inLineComment = true;
                i++;
                continue;
            }
            if (c == '/' && next == '*') {
                inBlockComment = true;
                i++;
                continue;
            }
            if (c == '"' || c == '\'' || c == '`') {
                quote = c;
            }
            out.append(c);
        }
        return out.toString();
    }

    private static boolean isSupportedCodeFile(String lower) {
        if (lower.endsWith(".min.js")) {
            return false;
        }
        for (String ext : CODE_EXTENSIONS) {
            if (lower.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isConfigFile(String lower) {
        for (String ext : CONFIG_EXTENSIONS) {
            if (lower.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isEnvFile(String name) {
        return ".env".equals(name) || name.startsWith(".env.");
    }

    private static boolean isUnsupportedCodeFile(String lower) {
        for (String ext : UNSUPPORTED_CODE_EXTENSIONS) {
            if (lower.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isTestOrFixturePath(String lower) {
        return lower.contains("/test/")
                || lower.startsWith("test/")
                || lower.contains("/tests/")
                || lower.startsWith("tests/")
                || lower.contains("/__tests__/")
                || lower.startsWith("__tests__/")
                || lower.contains("/fixtures/")
                || lower.startsWith("fixtures/")
                || lower.contains("/__mocks__/")
                || lower.startsWith("__mocks__/");
    }

    private static int severityRank(String severity) {
        return switch (severity) {
            case "CRITICAL" -> 0;
            case "HIGH" -> 1;
            case "MEDIUM" -> 2;
            default -> 3;
        };
    }

    private static Map<String, Integer> emptySeverityCounts() {
        Map<String, Integer> counts = new LinkedHashMap<>();
        counts.put("CRITICAL", 0);
        counts.put("HIGH", 0);
        counts.put("MEDIUM", 0);
        counts.put("LOW", 0);
        return counts;
    }

    private static String buildNote(
            int scannedFiles,
            int eligibleFiles,
            int totalFindings,
            int unsupportedCount,
            int skippedCount
    ) {
        StringBuilder sb = new StringBuilder();
        sb.append("Scanned ").append(scannedFiles).append(" of ").append(eligibleFiles)
                .append(" eligible file(s); detected ").append(totalFindings)
                .append(" potential security issue(s) (heuristic findings require human review).");
        if (skippedCount > 0) {
            sb.append(" ").append(skippedCount).append(" file(s) skipped or failed to parse.");
        }
        if (unsupportedCount > 0) {
            sb.append(" ").append(unsupportedCount).append(" unsupported language file(s) not scanned.");
        }
        return sb.toString();
    }

    private static String fileName(String path) {
        int slash = path.lastIndexOf('/');
        return slash >= 0 ? path.substring(slash + 1) : path;
    }
}
