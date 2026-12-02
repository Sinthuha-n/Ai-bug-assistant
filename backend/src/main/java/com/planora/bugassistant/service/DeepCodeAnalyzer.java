package com.planora.bugassistant.service;

import com.github.javaparser.JavaParser;
import com.github.javaparser.ParseResult;
import com.github.javaparser.ParserConfiguration;
import com.github.javaparser.ast.CompilationUnit;
import com.github.javaparser.ast.body.ConstructorDeclaration;
import com.github.javaparser.ast.body.MethodDeclaration;
import com.github.javaparser.ast.expr.AnnotationExpr;
import com.github.javaparser.ast.expr.BinaryExpr;
import com.github.javaparser.ast.expr.ConditionalExpr;
import com.github.javaparser.ast.stmt.CatchClause;
import com.github.javaparser.ast.stmt.DoStmt;
import com.github.javaparser.ast.stmt.ForEachStmt;
import com.github.javaparser.ast.stmt.ForStmt;
import com.github.javaparser.ast.stmt.IfStmt;
import com.github.javaparser.ast.stmt.SwitchEntry;
import com.github.javaparser.ast.stmt.WhileStmt;
import com.github.javaparser.ast.type.ClassOrInterfaceType;
import com.planora.bugassistant.dto.CodeAnalysisResult;
import com.planora.bugassistant.dto.CodeLocation;
import com.planora.bugassistant.dto.DetectedPattern;
import com.planora.bugassistant.dto.FunctionComplexityEntry;
import com.planora.bugassistant.dto.ParseFailureEntry;
import com.planora.bugassistant.dto.RepeatedCodeBlock;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

@Component
public class DeepCodeAnalyzer {

    public static final int MIN_BLOCK_TOKENS = 20;
    private static final int MAX_TOP_FUNCTIONS = 10;
    private static final int MAX_REPEATED_BLOCKS = 10;

    private static final Set<String> DECISION_KEYWORDS = Set.of(
            "if", "for", "while", "do", "case", "catch"
    );
    private static final Set<String> JAVA_TS_KEYWORDS = Set.of(
            "if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue",
            "return", "try", "catch", "finally", "throw", "throws", "new", "class", "interface",
            "extends", "implements", "import", "export", "from", "package", "public", "private",
            "protected", "static", "final", "void", "boolean", "int", "long", "double", "float",
            "const", "let", "var", "function", "async", "await", "type", "enum", "record", "null",
            "true", "false", "this", "super"
    );

    private final JavaParser javaParser = new JavaParser(
            new ParserConfiguration().setLanguageLevel(ParserConfiguration.LanguageLevel.JAVA_21)
    );

    public CodeAnalysisResult analyze(
            List<RepositoryFileEntry> files,
            Map<String, String> fileContents,
            boolean treeTruncated,
            boolean contentReadsIncomplete,
            RepositoryMetricsAnalyzer metricsAnalyzer
    ) {
        List<String> eligibleCodeFiles = new ArrayList<>();
        for (RepositoryFileEntry file : files) {
            String path = file.path();
            if (!metricsAnalyzer.isTestFile(path) && isDeepAnalysisTarget(path)) {
                eligibleCodeFiles.add(path);
            }
        }

        if (eligibleCodeFiles.isEmpty()) {
            String status = treeTruncated ? "PARTIAL" : "NOT_MEASURED";
            String note = treeTruncated
                    ? "Repository tree was truncated before Java or TypeScript/TSX files were found."
                    : "No non-test Java or TypeScript/TSX files detected in snapshot.";
            return new CodeAnalysisResult(
                    status,
                    note,
                    0,
                    List.of(),
                    List.of(),
                    emptyPatterns(),
                    List.of()
            );
        }

        List<FunctionComplexityEntry> functions = new ArrayList<>();
        List<ParseFailureEntry> parseFailures = new ArrayList<>();
        Map<String, List<CodeLocation>> patternLocations = initPatternMap();
        List<TokenizedFile> tokenizedFiles = new ArrayList<>();
        int analyzedFiles = 0;

        for (String path : eligibleCodeFiles) {
            String content = fileContents.get(path);
            if (content == null) {
                continue;
            }
            analyzedFiles++;

            if (path.toLowerCase(Locale.ROOT).endsWith(".java")) {
                analyzeJavaFile(path, content, functions, parseFailures, patternLocations);
            } else {
                analyzeTypeScriptFile(path, content, functions, parseFailures);
            }

            List<Token> tokens = tokenize(content);
            if (tokens.size() >= MIN_BLOCK_TOKENS) {
                tokenizedFiles.add(new TokenizedFile(path, tokens));
            }
        }

        functions.sort(Comparator
                .comparingInt(FunctionComplexityEntry::complexity).reversed()
                .thenComparing(FunctionComplexityEntry::filePath)
                .thenComparingInt(FunctionComplexityEntry::startLine));
        List<FunctionComplexityEntry> topFunctions = functions.size() <= MAX_TOP_FUNCTIONS
                ? List.copyOf(functions)
                : List.copyOf(functions.subList(0, MAX_TOP_FUNCTIONS));

        List<RepeatedCodeBlock> repeatedBlocks = findRepeatedBlocks(tokenizedFiles);

        List<DetectedPattern> patterns = List.of(
                toPattern("spring_security", "Spring Security Configuration", patternLocations),
                toPattern("websocket_handlers", "WebSocket Handlers", patternLocations),
                toPattern("controller_layer", "Controller Layer", patternLocations),
                toPattern("service_layer", "Service Layer", patternLocations),
                toPattern("repository_layer", "Repository Layer", patternLocations)
        );

        boolean hasIncomplete = treeTruncated
                || contentReadsIncomplete
                || analyzedFiles < eligibleCodeFiles.size()
                || !parseFailures.isEmpty();

        String status;
        String note;
        if (analyzedFiles == 0) {
            status = "NOT_MEASURED";
            note = "Eligible Java/TypeScript files could not be read within snapshot limits.";
        } else if (hasIncomplete) {
            status = "PARTIAL";
            if (!parseFailures.isEmpty()) {
                note = "Partial analysis: " + parseFailures.size() + " file(s) had parse errors"
                        + (contentReadsIncomplete || treeTruncated ? " and snapshot read limits were reached." : ".");
            } else {
                note = "Partial analysis: snapshot read limits or tree truncation skipped some files.";
            }
        } else {
            status = "MEASURED";
            note = "Parsed " + analyzedFiles + " non-test Java and TypeScript/TSX file(s) at the inspected commit.";
        }

        return new CodeAnalysisResult(
                status,
                note,
                analyzedFiles,
                topFunctions,
                repeatedBlocks,
                patterns,
                parseFailures
        );
    }

    private boolean isDeepAnalysisTarget(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        return lower.endsWith(".java") || lower.endsWith(".ts") || lower.endsWith(".tsx");
    }

    private void analyzeJavaFile(
            String path,
            String content,
            List<FunctionComplexityEntry> functions,
            List<ParseFailureEntry> parseFailures,
            Map<String, List<CodeLocation>> patternLocations
    ) {
        ParseResult<CompilationUnit> parsed = javaParser.parse(content);
        if (!parsed.isSuccessful() || parsed.getResult().isEmpty()) {
            String reason = parsed.getProblems().isEmpty()
                    ? "Unable to parse Java source file."
                    : parsed.getProblems().get(0).getVerboseMessage().lines().findFirst().orElse("Java syntax error.");
            parseFailures.add(new ParseFailureEntry(path, reason));
            return;
        }

        CompilationUnit cu = parsed.getResult().get();

        for (MethodDeclaration method : cu.findAll(MethodDeclaration.class)) {
            int score = 1
                    + method.findAll(IfStmt.class).size()
                    + method.findAll(ForStmt.class).size()
                    + method.findAll(ForEachStmt.class).size()
                    + method.findAll(WhileStmt.class).size()
                    + method.findAll(DoStmt.class).size()
                    + method.findAll(CatchClause.class).size()
                    + method.findAll(ConditionalExpr.class).size();

            for (SwitchEntry entry : method.findAll(SwitchEntry.class)) {
                if (!entry.getLabels().isEmpty()) {
                    score += entry.getLabels().size();
                }
            }
            for (BinaryExpr expr : method.findAll(BinaryExpr.class)) {
                if (expr.getOperator() == BinaryExpr.Operator.AND || expr.getOperator() == BinaryExpr.Operator.OR) {
                    score++;
                }
            }

            int start = method.getBegin().map(p -> p.line).orElse(1);
            int end = method.getEnd().map(p -> p.line).orElse(start);
            functions.add(new FunctionComplexityEntry(method.getNameAsString(), "Java", score, path, start, end));
        }

        for (ConstructorDeclaration ctor : cu.findAll(ConstructorDeclaration.class)) {
            int score = 1
                    + ctor.findAll(IfStmt.class).size()
                    + ctor.findAll(ForStmt.class).size()
                    + ctor.findAll(ForEachStmt.class).size()
                    + ctor.findAll(WhileStmt.class).size()
                    + ctor.findAll(DoStmt.class).size()
                    + ctor.findAll(CatchClause.class).size()
                    + ctor.findAll(ConditionalExpr.class).size();
            for (BinaryExpr expr : ctor.findAll(BinaryExpr.class)) {
                if (expr.getOperator() == BinaryExpr.Operator.AND || expr.getOperator() == BinaryExpr.Operator.OR) {
                    score++;
                }
            }
            int start = ctor.getBegin().map(p -> p.line).orElse(1);
            int end = ctor.getEnd().map(p -> p.line).orElse(start);
            functions.add(new FunctionComplexityEntry(ctor.getNameAsString(), "Java", score, path, start, end));
        }

        for (AnnotationExpr ann : cu.findAll(AnnotationExpr.class)) {
            String name = ann.getNameAsString();
            int line = ann.getBegin().map(p -> p.line).orElse(1);
            CodeLocation loc = new CodeLocation(path, line, line);

            if ("EnableWebSecurity".equals(name) || "PreAuthorize".equals(name)) {
                addUniqueLocation(patternLocations.get("spring_security"), loc);
            } else if ("EnableWebSocket".equals(name) || "EnableWebSocketMessageBroker".equals(name)
                    || "ServerEndpoint".equals(name) || "MessageMapping".equals(name)) {
                addUniqueLocation(patternLocations.get("websocket_handlers"), loc);
            } else if ("RestController".equals(name) || "Controller".equals(name)) {
                addUniqueLocation(patternLocations.get("controller_layer"), loc);
            } else if ("Service".equals(name)) {
                addUniqueLocation(patternLocations.get("service_layer"), loc);
            } else if ("Repository".equals(name)) {
                addUniqueLocation(patternLocations.get("repository_layer"), loc);
            }
        }

        for (ClassOrInterfaceType type : cu.findAll(ClassOrInterfaceType.class)) {
            String name = type.getNameAsString();
            int line = type.getBegin().map(p -> p.line).orElse(1);
            CodeLocation loc = new CodeLocation(path, line, line);

            if ("SecurityFilterChain".equals(name) || "HttpSecurity".equals(name)) {
                addUniqueLocation(patternLocations.get("spring_security"), loc);
            } else if ("WebSocketHandler".equals(name) || "TextWebSocketHandler".equals(name)
                    || "WebSocketConfigurer".equals(name)) {
                addUniqueLocation(patternLocations.get("websocket_handlers"), loc);
            } else if ("JdbcTemplate".equals(name) || "JpaRepository".equals(name) || "CrudRepository".equals(name)) {
                addUniqueLocation(patternLocations.get("repository_layer"), loc);
            }
        }
    }

    private void analyzeTypeScriptFile(
            String path,
            String content,
            List<FunctionComplexityEntry> functions,
            List<ParseFailureEntry> parseFailures
    ) {
        List<Token> tokens = tokenize(content);
        int braceBalance = 0;
        for (Token t : tokens) {
            if ("{".equals(t.raw())) {
                braceBalance++;
            } else if ("}".equals(t.raw())) {
                braceBalance--;
            }
        }
        if (braceBalance != 0) {
            parseFailures.add(new ParseFailureEntry(path, "Unbalanced braces in TypeScript/TSX file."));
            return;
        }

        for (int i = 0; i < tokens.size(); i++) {
            Token current = tokens.get(i);
            String fnName = null;
            int bodyStartIdx = -1;

            // Pattern 1: function foo(...) { ... }
            if ("function".equals(current.raw()) && i + 1 < tokens.size() && tokens.get(i + 1).kind() == TokenKind.WORD) {
                fnName = tokens.get(i + 1).raw();
                bodyStartIdx = findFunctionBodyBrace(tokens, i + 2);
            }
            // Pattern 2: const foo = (...) => { ... } or const foo = async (...) => { ... }
            else if (("const".equals(current.raw()) || "let".equals(current.raw()))
                    && i + 2 < tokens.size()
                    && tokens.get(i + 1).kind() == TokenKind.WORD
                    && "=".equals(tokens.get(i + 2).raw())) {
                int arrowIdx = findArrowInStatement(tokens, i + 3);
                if (arrowIdx >= 0 && arrowIdx + 1 < tokens.size() && "{".equals(tokens.get(arrowIdx + 1).raw())) {
                    fnName = tokens.get(i + 1).raw();
                    bodyStartIdx = arrowIdx + 1;
                }
            }

            if (fnName != null && bodyStartIdx >= 0) {
                int bodyEndIdx = findMatchingBrace(tokens, bodyStartIdx);
                if (bodyEndIdx > bodyStartIdx) {
                    int score = 1;
                    for (int j = bodyStartIdx + 1; j < bodyEndIdx; j++) {
                        String raw = tokens.get(j).raw();
                        if (DECISION_KEYWORDS.contains(raw)
                                || "&&".equals(raw)
                                || "||".equals(raw)
                                || "?".equals(raw)) {
                            score++;
                        }
                    }
                    int startLine = current.line();
                    int endLine = tokens.get(bodyEndIdx).line();
                    functions.add(new FunctionComplexityEntry(fnName, "TypeScript", score, path, startLine, endLine));
                }
            }
        }
    }

    private int findFunctionBodyBrace(List<Token> tokens, int fromIdx) {
        int parenDepth = 0;
        for (int i = fromIdx; i < tokens.size(); i++) {
            String raw = tokens.get(i).raw();
            if ("(".equals(raw)) {
                parenDepth++;
            } else if (")".equals(raw)) {
                parenDepth = Math.max(0, parenDepth - 1);
            } else if ("{".equals(raw) && parenDepth == 0) {
                return i;
            } else if (";".equals(raw) && parenDepth == 0) {
                return -1;
            }
        }
        return -1;
    }

    private int findArrowInStatement(List<Token> tokens, int fromIdx) {
        int parenDepth = 0;
        for (int i = fromIdx; i < tokens.size() && i < fromIdx + 40; i++) {
            String raw = tokens.get(i).raw();
            if ("(".equals(raw)) {
                parenDepth++;
            } else if (")".equals(raw)) {
                parenDepth = Math.max(0, parenDepth - 1);
            } else if ("=>".equals(raw) && parenDepth == 0) {
                return i;
            } else if (";".equals(raw) && parenDepth == 0) {
                return -1;
            }
        }
        return -1;
    }

    private int findMatchingBrace(List<Token> tokens, int openIdx) {
        int depth = 0;
        for (int i = openIdx; i < tokens.size(); i++) {
            String raw = tokens.get(i).raw();
            if ("{".equals(raw)) {
                depth++;
            } else if ("}".equals(raw)) {
                depth--;
                if (depth == 0) {
                    return i;
                }
            }
        }
        return -1;
    }

    private List<RepeatedCodeBlock> findRepeatedBlocks(List<TokenizedFile> tokenizedFiles) {
        Map<String, List<CodeLocation>> seenWindows = new HashMap<>();
        List<RepeatedCodeBlock> results = new ArrayList<>();

        for (TokenizedFile tf : tokenizedFiles) {
            List<Token> tokens = tf.tokens();
            for (int i = 0; i <= tokens.size() - MIN_BLOCK_TOKENS; i++) {
                int startLine = tokens.get(i).line();
                int endLine = tokens.get(i + MIN_BLOCK_TOKENS - 1).line();
                if (endLine - startLine < 2) {
                    continue;
                }

                StringBuilder keyBuilder = new StringBuilder();
                for (int k = 0; k < MIN_BLOCK_TOKENS; k++) {
                    if (k > 0) {
                        keyBuilder.append(' ');
                    }
                    keyBuilder.append(tokens.get(i + k).normalized());
                }
                String key = keyBuilder.toString();
                CodeLocation currentLoc = new CodeLocation(tf.path(), startLine, endLine);

                List<CodeLocation> existing = seenWindows.computeIfAbsent(key, ignored -> new ArrayList<>());
                for (CodeLocation firstLoc : existing) {
                    if (!overlaps(firstLoc, currentLoc) && !isDuplicateBlockReport(results, firstLoc, currentLoc)) {
                        results.add(new RepeatedCodeBlock(MIN_BLOCK_TOKENS, firstLoc, currentLoc));
                        if (results.size() >= MAX_REPEATED_BLOCKS) {
                            return results;
                        }
                        break;
                    }
                }
                existing.add(currentLoc);
            }
        }

        return results;
    }

    private boolean overlaps(CodeLocation a, CodeLocation b) {
        return a.filePath().equals(b.filePath())
                && a.startLine() <= b.endLine()
                && b.startLine() <= a.endLine();
    }

    private boolean isDuplicateBlockReport(List<RepeatedCodeBlock> results, CodeLocation first, CodeLocation second) {
        for (RepeatedCodeBlock block : results) {
            if (overlaps(block.firstLocation(), first) && overlaps(block.secondLocation(), second)) {
                return true;
            }
        }
        return false;
    }

    List<Token> tokenize(String content) {
        List<Token> tokens = new ArrayList<>();
        int len = content.length();
        int line = 1;
        int i = 0;

        while (i < len) {
            char c = content.charAt(i);

            if (c == '\n') {
                line++;
                i++;
                continue;
            }
            if (Character.isWhitespace(c)) {
                i++;
                continue;
            }

            // Line comment
            if (c == '/' && i + 1 < len && content.charAt(i + 1) == '/') {
                i += 2;
                while (i < len && content.charAt(i) != '\n') {
                    i++;
                }
                continue;
            }

            // Block comment
            if (c == '/' && i + 1 < len && content.charAt(i + 1) == '*') {
                i += 2;
                while (i < len) {
                    if (content.charAt(i) == '\n') {
                        line++;
                    }
                    if (content.charAt(i) == '*' && i + 1 < len && content.charAt(i + 1) == '/') {
                        i += 2;
                        break;
                    }
                    i++;
                }
                continue;
            }

            // String or template literal
            if (c == '"' || c == '\'' || c == '`') {
                char quote = c;
                int startLine = line;
                i++;
                while (i < len) {
                    char sc = content.charAt(i);
                    if (sc == '\n') {
                        line++;
                    }
                    if (sc == '\\') {
                        i += 2;
                        continue;
                    }
                    if (sc == quote) {
                        i++;
                        break;
                    }
                    i++;
                }
                tokens.add(new Token(TokenKind.STRING, "\"\"", "$STR", startLine));
                continue;
            }

            // Two-character operators
            if (i + 1 < len) {
                String two = content.substring(i, i + 2);
                if ("&&".equals(two) || "||".equals(two) || "=>".equals(two)
                        || "==".equals(two) || "!=".equals(two) || "<=".equals(two) || ">=".equals(two)) {
                    tokens.add(new Token(TokenKind.OP, two, two, line));
                    i += 2;
                    continue;
                }
            }

            // Identifier or keyword
            if (Character.isJavaIdentifierStart(c)) {
                int start = i;
                i++;
                while (i < len && Character.isJavaIdentifierPart(content.charAt(i))) {
                    i++;
                }
                String word = content.substring(start, i);
                String norm = JAVA_TS_KEYWORDS.contains(word) ? word : "$ID";
                tokens.add(new Token(TokenKind.WORD, word, norm, line));
                continue;
            }

            // Number literal
            if (Character.isDigit(c)) {
                i++;
                while (i < len && (Character.isLetterOrDigit(content.charAt(i)) || content.charAt(i) == '.')) {
                    i++;
                }
                tokens.add(new Token(TokenKind.NUM, "0", "$NUM", line));
                continue;
            }

            // Single-character punctuation/operator
            String single = String.valueOf(c);
            tokens.add(new Token(TokenKind.OP, single, single, line));
            i++;
        }

        return tokens;
    }

    private Map<String, List<CodeLocation>> initPatternMap() {
        Map<String, List<CodeLocation>> map = new LinkedHashMap<>();
        map.put("spring_security", new ArrayList<>());
        map.put("websocket_handlers", new ArrayList<>());
        map.put("controller_layer", new ArrayList<>());
        map.put("service_layer", new ArrayList<>());
        map.put("repository_layer", new ArrayList<>());
        return map;
    }

    private List<DetectedPattern> emptyPatterns() {
        Map<String, List<CodeLocation>> empty = initPatternMap();
        return List.of(
                toPattern("spring_security", "Spring Security Configuration", empty),
                toPattern("websocket_handlers", "WebSocket Handlers", empty),
                toPattern("controller_layer", "Controller Layer", empty),
                toPattern("service_layer", "Service Layer", empty),
                toPattern("repository_layer", "Repository Layer", empty)
        );
    }

    private DetectedPattern toPattern(String id, String name, Map<String, List<CodeLocation>> map) {
        List<CodeLocation> locs = map.getOrDefault(id, List.of());
        return new DetectedPattern(id, name, !locs.isEmpty(), List.copyOf(locs));
    }

    private void addUniqueLocation(List<CodeLocation> list, CodeLocation loc) {
        if (!list.contains(loc)) {
            list.add(loc);
        }
    }

    enum TokenKind {
        WORD, STRING, NUM, OP
    }

    record Token(TokenKind kind, String raw, String normalized, int line) {
    }

    record TokenizedFile(String path, List<Token> tokens) {
    }
}
