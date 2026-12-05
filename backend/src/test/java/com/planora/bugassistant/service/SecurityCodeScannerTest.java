package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityScanResult;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SecurityCodeScannerTest {

    private final RepositoryMetricsAnalyzer metricsAnalyzer = new RepositoryMetricsAnalyzer(new ObjectMapper());
    private final SecurityCodeScanner scanner = new SecurityCodeScanner();

    @Test
    void scan_detectsAllSupportedSecurityPatternsWithExactLinesAndMaskedSecrets() {
        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("src/main/java/com/acme/UserDao.java", 400L),
                new RepositoryFileEntry("src/client/api.ts", 350L),
                new RepositoryFileEntry(".env.production", 120L),
                new RepositoryFileEntry("src/main/resources/application-prod.properties", 140L)
        );

        String rawOpenAiKey = "sk-proj1234567890abcdef123456";
        String rawDbPass = "Sup3rS3cretProdPass!";

        Map<String, String> contents = Map.of(
                "src/main/java/com/acme/UserDao.java", """
                        package com.acme;
                        import java.security.MessageDigest;
                        public class UserDao {
                            String findUser(String id) throws Exception {
                                MessageDigest md = MessageDigest.getInstance("MD5");
                                return "SELECT * FROM users WHERE id = " + id;
                            }
                        }
                        """,
                "src/client/api.ts", """
                        const apiKey = "%s";
                        const tlsConfig = { rejectUnauthorized: false };
                        const corsOpts = { origin: '*' };
                        export function renderHtml(el: HTMLElement, html: string) {
                          el.innerHTML = html;
                        }
                        """.formatted(rawOpenAiKey),
                ".env.production", """
                        DB_PASSWORD=%s
                        NODE_ENV=development
                        """.formatted(rawDbPass),
                "src/main/resources/application-prod.properties", """
                        server.error.include-stacktrace=always
                        """
        );

        SecurityScanResult result = scanner.scan("abc1234", files, contents, false, false, metricsAnalyzer);

        assertThat(result.status()).isEqualTo("MEASURED");
        assertThat(result.scannedFiles()).isEqualTo(4);
        assertThat(result.totalFindings()).isEqualTo(9);

        // Verify exact file and line references
        assertThat(result.findings()).anySatisfy(f -> {
            assertThat(f.ruleId()).isEqualTo("SEC-CRYPTO-001");
            assertThat(f.filePath()).isEqualTo("src/main/java/com/acme/UserDao.java");
            assertThat(f.startLine()).isEqualTo(5);
        });
        assertThat(result.findings()).anySatisfy(f -> {
            assertThat(f.ruleId()).isEqualTo("SEC-SQLI-001");
            assertThat(f.filePath()).isEqualTo("src/main/java/com/acme/UserDao.java");
            assertThat(f.startLine()).isEqualTo(6);
        });
        assertThat(result.findings()).anySatisfy(f -> {
            assertThat(f.ruleId()).isEqualTo("SEC-SECRET-001");
            assertThat(f.filePath()).isEqualTo("src/client/api.ts");
            assertThat(f.startLine()).isEqualTo(1);
            assertThat(f.evidence()).doesNotContain(rawOpenAiKey);
            assertThat(f.evidence()).contains("sk-****");
        });
        assertThat(result.findings()).anySatisfy(f -> {
            assertThat(f.ruleId()).isEqualTo("SEC-TLS-001");
            assertThat(f.filePath()).isEqualTo("src/client/api.ts");
            assertThat(f.startLine()).isEqualTo(2);
        });
        assertThat(result.findings()).anySatisfy(f -> {
            assertThat(f.ruleId()).isEqualTo("SEC-CORS-001");
            assertThat(f.filePath()).isEqualTo("src/client/api.ts");
            assertThat(f.startLine()).isEqualTo(3);
        });
        assertThat(result.findings()).anySatisfy(f -> {
            assertThat(f.ruleId()).isEqualTo("SEC-XSS-001");
            assertThat(f.filePath()).isEqualTo("src/client/api.ts");
            assertThat(f.startLine()).isEqualTo(5);
        });
        assertThat(result.findings()).anySatisfy(f -> {
            assertThat(f.ruleId()).isEqualTo("SEC-ENV-001");
            assertThat(f.filePath()).isEqualTo(".env.production");
            assertThat(f.startLine()).isEqualTo(1);
            assertThat(f.evidence()).doesNotContain(rawDbPass);
            assertThat(f.evidence()).contains("DB_PASSWORD=Sup****");
        });
        assertThat(result.findings()).anySatisfy(f -> {
            assertThat(f.ruleId()).isEqualTo("SEC-DEBUG-001");
            assertThat(f.filePath()).isEqualTo("src/main/resources/application-prod.properties");
            assertThat(f.startLine()).isEqualTo(1);
        });
    }

    @Test
    void scan_ignoresPlaceholdersCommentsTemplatesAndTestFixtures() {
        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("src/SafeService.ts", 200L),
                new RepositoryFileEntry(".env.example", 100L),
                new RepositoryFileEntry("src/test/java/com/acme/SecurityFixtureTest.java", 200L),
                new RepositoryFileEntry("src/__tests__/secrets.test.ts", 150L),
                new RepositoryFileEntry("src/main/resources/application.properties", 100L)
        );

        Map<String, String> contents = Map.of(
                "src/SafeService.ts", """
                        // const apiKey = "sk-proj1234567890abcdef123456";
                        const apiKey = process.env.OPENAI_API_KEY;
                        const placeholderKey = "your-api-key-here";
                        export const ok = true;
                        """,
                ".env.example", """
                        OPENAI_API_KEY=your-openai-api-key
                        DB_PASSWORD=changeme
                        """,
                "src/main/resources/application.properties", """
                        openai.api-key=${OPENAI_API_KEY:}
                        """
        );

        SecurityScanResult result = scanner.scan("abc1234", files, contents, false, false, metricsAnalyzer);

        assertThat(result.status()).isEqualTo("MEASURED");
        assertThat(result.scannedFiles()).isEqualTo(3);
        assertThat(result.totalFindings()).isZero();
        assertThat(result.findings()).isEmpty();
    }

    @Test
    void scan_reportsPartialScanParseFailuresAndUnsupportedLanguages() {
        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("src/Broken.java", 50L),
                new RepositoryFileEntry("src/Skipped.ts", 50L),
                new RepositoryFileEntry("scripts/deploy.py", 120L),
                new RepositoryFileEntry("cmd/server.go", 200L)
        );

        Map<String, String> contents = Map.of(
                "src/Broken.java", "public class Broken { void bad( { }"
        );

        SecurityScanResult result = scanner.scan("deadbeef", files, contents, false, true, metricsAnalyzer);

        assertThat(result.status()).isEqualTo("NOT_MEASURED");
        assertThat(result.scannedFiles()).isZero();
        assertThat(result.unsupportedFiles()).containsExactlyInAnyOrder("scripts/deploy.py", "cmd/server.go");
        assertThat(result.skippedOrFailedFiles()).hasSize(2);
        assertThat(result.skippedOrFailedFiles()).extracting("filePath")
                .containsExactlyInAnyOrder("src/Broken.java", "src/Skipped.ts");
    }
}
