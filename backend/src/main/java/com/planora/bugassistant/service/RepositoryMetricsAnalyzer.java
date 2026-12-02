package com.planora.bugassistant.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import com.planora.bugassistant.dto.RepositoryMetric;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;

@Component
public class RepositoryMetricsAnalyzer {

    private static final int MAX_EVIDENCE_PATHS = 5;
    private static final Set<String> SOURCE_EXTENSIONS = Set.of(
            ".ts", ".tsx", ".js", ".jsx", ".java", ".kt", ".sql", ".css", ".scss", ".html"
    );
    private static final Set<String> LOCKFILES = Set.of(
            "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb"
    );
    private static final Pattern SPRING_ROUTE_PATTERN = Pattern.compile(
            "@(?:GetMapping|PostMapping|PutMapping|DeleteMapping|PatchMapping|RequestMapping)\\b"
    );
    private static final Pattern SQL_CREATE_TABLE_PATTERN = Pattern.compile(
            "(?i)\\bCREATE\\s+TABLE\\b"
    );
    private static final Pattern MAVEN_DEPENDENCY_PATTERN = Pattern.compile(
            "(?s)<dependency\\b[^>]*>(.*?)</dependency>"
    );
    private static final Pattern MAVEN_TEST_SCOPE_PATTERN = Pattern.compile(
            "(?s)<scope>\\s*test\\s*</scope>"
    );

    private final ObjectMapper objectMapper;

    public RepositoryMetricsAnalyzer(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public boolean isEligibleForContentRead(String path) {
        String fileName = fileName(path).toLowerCase(Locale.ROOT);
        if (LOCKFILES.contains(fileName) || fileName.endsWith(".min.js") || fileName.endsWith(".min.css")) {
            return false;
        }
        return "package.json".equals(fileName)
                || "pom.xml".equals(fileName)
                || (isSourceFile(path) && !isTestFile(path));
    }

    public boolean isSourceFile(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".min.js") || lower.endsWith(".min.css")) {
            return false;
        }
        for (String ext : SOURCE_EXTENSIONS) {
            if (lower.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    public boolean isTestFile(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        String name = fileName(lower);
        return lower.contains("/__tests__/")
                || lower.startsWith("__tests__/")
                || lower.contains("/src/test/")
                || lower.startsWith("src/test/")
                || name.contains(".test.")
                || name.contains(".spec.")
                || name.endsWith("test.java")
                || name.endsWith("tests.java")
                || name.endsWith("it.java");
    }

    public List<RepositoryMetric> analyze(
            List<RepositoryFileEntry> files,
            boolean treeTruncated,
            java.util.Map<String, String> fileContents,
            boolean contentReadsIncomplete
    ) {
        List<String> sourcePaths = new ArrayList<>();
        List<String> testPaths = new ArrayList<>();
        List<String> manifestPaths = new ArrayList<>();
        List<String> javaPaths = new ArrayList<>();
        List<String> sqlPaths = new ArrayList<>();
        Set<String> modules = new LinkedHashSet<>();

        for (RepositoryFileEntry file : files) {
            String path = file.path();
            String name = fileName(path).toLowerCase(Locale.ROOT);

            if ("package.json".equals(name) || "pom.xml".equals(name)) {
                manifestPaths.add(path);
                modules.add(parentOrRoot(path));
            }

            if (isTestFile(path)) {
                testPaths.add(path);
                continue;
            }

            if (isSourceFile(path)) {
                sourcePaths.add(path);
                collectModuleFromSourcePath(path, modules);
                if (path.toLowerCase(Locale.ROOT).endsWith(".java") || path.toLowerCase(Locale.ROOT).endsWith(".kt")) {
                    javaPaths.add(path);
                } else if (path.toLowerCase(Locale.ROOT).endsWith(".sql")) {
                    sqlPaths.add(path);
                }
            }
        }

        int nonblankLines = 0;
        int readableSourceFiles = 0;
        boolean sourcePartial = treeTruncated || contentReadsIncomplete;
        List<String> lineEvidence = new ArrayList<>();

        for (String path : sourcePaths) {
            String content = fileContents.get(path);
            if (content == null) {
                sourcePartial = true;
                continue;
            }
            readableSourceFiles++;
            nonblankLines += countNonblankLines(content);
            if (lineEvidence.size() < MAX_EVIDENCE_PATHS) {
                lineEvidence.add(path);
            }
        }

        String linesStatus;
        Integer linesValue;
        String linesNote;
        if (sourcePaths.isEmpty()) {
            linesStatus = treeTruncated ? "PARTIAL" : "NOT_MEASURED";
            linesValue = null;
            linesNote = "No eligible source files found in snapshot.";
        } else if (readableSourceFiles == 0) {
            linesStatus = "NOT_MEASURED";
            linesValue = null;
            linesNote = "Source file contents could not be read.";
        } else {
            linesStatus = sourcePartial ? "PARTIAL" : "MEASURED";
            linesValue = nonblankLines;
            linesNote = sourcePartial
                    ? "Counted nonblank lines across " + readableSourceFiles + " of " + sourcePaths.size() + " source files (some files skipped or tree truncated)."
                    : "Counted nonblank lines (including comments) across all " + readableSourceFiles + " source files.";
        }

        int runtimeDeps = 0;
        int devDeps = 0;
        int readableManifests = 0;
        boolean manifestPartial = treeTruncated || contentReadsIncomplete;
        List<String> manifestEvidence = new ArrayList<>();

        for (String path : manifestPaths) {
            String content = fileContents.get(path);
            if (content == null) {
                manifestPartial = true;
                continue;
            }
            String name = fileName(path).toLowerCase(Locale.ROOT);
            if ("package.json".equals(name)) {
                try {
                    JsonNode pkg = objectMapper.readTree(content);
                    runtimeDeps += pkg.path("dependencies").isObject() ? pkg.path("dependencies").size() : 0;
                    devDeps += pkg.path("devDependencies").isObject() ? pkg.path("devDependencies").size() : 0;
                    readableManifests++;
                    if (manifestEvidence.size() < MAX_EVIDENCE_PATHS) {
                        manifestEvidence.add(path);
                    }
                } catch (Exception ex) {
                    manifestPartial = true;
                }
            } else if ("pom.xml".equals(name)) {
                Matcher depMatcher = MAVEN_DEPENDENCY_PATTERN.matcher(content);
                while (depMatcher.find()) {
                    String depBlock = depMatcher.group(1);
                    if (MAVEN_TEST_SCOPE_PATTERN.matcher(depBlock).find()) {
                        devDeps++;
                    } else {
                        runtimeDeps++;
                    }
                }
                readableManifests++;
                if (manifestEvidence.size() < MAX_EVIDENCE_PATHS) {
                    manifestEvidence.add(path);
                }
            }
        }

        String depStatus = manifestPaths.isEmpty()
                ? (treeTruncated ? "PARTIAL" : "NOT_MEASURED")
                : (readableManifests == 0 ? "NOT_MEASURED" : (manifestPartial ? "PARTIAL" : "MEASURED"));
        Integer runtimeDepValue = "NOT_MEASURED".equals(depStatus) ? null : runtimeDeps;
        Integer devDepValue = "NOT_MEASURED".equals(depStatus) ? null : devDeps;
        String depNote = manifestPaths.isEmpty()
                ? "No package.json or pom.xml manifests detected."
                : "Parsed " + readableManifests + " of " + manifestPaths.size() + " dependency manifest(s).";

        int springRoutes = 0;
        int readableJavaFiles = 0;
        boolean javaPartial = treeTruncated || contentReadsIncomplete;
        List<String> routeEvidence = new ArrayList<>();
        for (String path : javaPaths) {
            String content = fileContents.get(path);
            if (content == null) {
                javaPartial = true;
                continue;
            }
            readableJavaFiles++;
            int count = countMatches(SPRING_ROUTE_PATTERN, content);
            if (count > 0) {
                springRoutes += count;
                if (routeEvidence.size() < MAX_EVIDENCE_PATHS) {
                    routeEvidence.add(path);
                }
            }
        }
        String springStatus = javaPaths.isEmpty()
                ? (treeTruncated ? "PARTIAL" : "NOT_MEASURED")
                : (readableJavaFiles == 0 ? "NOT_MEASURED" : (javaPartial ? "PARTIAL" : "MEASURED"));
        Integer springValue = "NOT_MEASURED".equals(springStatus) ? null : springRoutes;
        String springNote = javaPaths.isEmpty()
                ? "No Java or Kotlin source files detected."
                : "Matched Spring MVC mapping annotations across " + readableJavaFiles + " JVM source file(s).";

        int sqlTables = 0;
        int readableSqlFiles = 0;
        boolean sqlPartial = treeTruncated || contentReadsIncomplete;
        List<String> sqlEvidence = new ArrayList<>();
        for (String path : sqlPaths) {
            String content = fileContents.get(path);
            if (content == null) {
                sqlPartial = true;
                continue;
            }
            readableSqlFiles++;
            int count = countMatches(SQL_CREATE_TABLE_PATTERN, content);
            if (count > 0) {
                sqlTables += count;
                if (sqlEvidence.size() < MAX_EVIDENCE_PATHS) {
                    sqlEvidence.add(path);
                }
            }
        }
        String sqlStatus = sqlPaths.isEmpty()
                ? (treeTruncated ? "PARTIAL" : "NOT_MEASURED")
                : (readableSqlFiles == 0 ? "NOT_MEASURED" : (sqlPartial ? "PARTIAL" : "MEASURED"));
        Integer sqlValue = "NOT_MEASURED".equals(sqlStatus) ? null : sqlTables;
        String sqlNote = sqlPaths.isEmpty()
                ? "No .sql files detected in snapshot."
                : "Matched CREATE TABLE declarations across " + readableSqlFiles + " SQL file(s).";

        String treeMetricStatus = treeTruncated ? "PARTIAL" : "MEASURED";

        return List.of(
                new RepositoryMetric(
                        "source_files",
                        "Source Files",
                        sourcePaths.size(),
                        treeMetricStatus,
                        "files",
                        "Eligible non-test source files excluding generated/vendor paths and lockfiles.",
                        limitEvidence(sourcePaths)
                ),
                new RepositoryMetric(
                        "nonblank_source_lines",
                        "Nonblank Source Lines",
                        linesValue,
                        linesStatus,
                        "lines",
                        linesNote,
                        lineEvidence
                ),
                new RepositoryMetric(
                        "modules",
                        "Modules",
                        modules.size(),
                        treeMetricStatus,
                        "modules",
                        "Distinct package.json/pom.xml roots and top-level source directories.",
                        limitEvidence(new ArrayList<>(modules))
                ),
                new RepositoryMetric(
                        "runtime_dependencies",
                        "Runtime Dependencies",
                        runtimeDepValue,
                        depStatus,
                        "deps",
                        depNote + " Includes npm dependencies and non-test Maven dependencies.",
                        manifestEvidence
                ),
                new RepositoryMetric(
                        "dev_dependencies",
                        "Dev & Test Dependencies",
                        devDepValue,
                        depStatus,
                        "deps",
                        depNote + " Includes npm devDependencies and Maven test-scoped dependencies.",
                        manifestEvidence
                ),
                new RepositoryMetric(
                        "spring_routes",
                        "Spring MVC Routes",
                        springValue,
                        springStatus,
                        "routes",
                        springNote,
                        routeEvidence
                ),
                new RepositoryMetric(
                        "sql_tables",
                        "SQL Tables",
                        sqlValue,
                        sqlStatus,
                        "tables",
                        sqlNote,
                        sqlEvidence
                ),
                new RepositoryMetric(
                        "test_files",
                        "Test Files",
                        testPaths.size(),
                        treeMetricStatus,
                        "files",
                        "Test files matching *.test.*, *.spec.*, *Test.java, *Tests.java, *IT.java, __tests__/, or src/test/.",
                        limitEvidence(testPaths)
                )
        );
    }

    private int countNonblankLines(String content) {
        int count = 0;
        String[] lines = content.split("\\R");
        for (String line : lines) {
            if (!line.trim().isEmpty()) {
                count++;
            }
        }
        return count;
    }

    private int countMatches(Pattern pattern, String content) {
        Matcher matcher = pattern.matcher(content);
        int count = 0;
        while (matcher.find()) {
            count++;
        }
        return count;
    }

    private List<String> limitEvidence(List<String> paths) {
        return paths.size() <= MAX_EVIDENCE_PATHS
                ? List.copyOf(paths)
                : List.copyOf(paths.subList(0, MAX_EVIDENCE_PATHS));
    }

    private String fileName(String path) {
        int idx = path.lastIndexOf('/');
        return idx >= 0 ? path.substring(idx + 1) : path;
    }

    private String parentOrRoot(String path) {
        int idx = path.lastIndexOf('/');
        return idx > 0 ? path.substring(0, idx) : ".";
    }

    private void collectModuleFromSourcePath(String path, Set<String> modules) {
        int srcIdx = path.indexOf("src/");
        if (srcIdx >= 0) {
            String afterSrc = path.substring(srcIdx + 4);
            String prefix = path.substring(0, srcIdx + 4);
            int slash = afterSrc.indexOf('/');
            if (slash > 0) {
                modules.add(prefix + afterSrc.substring(0, slash));
            }
        }
    }
}
