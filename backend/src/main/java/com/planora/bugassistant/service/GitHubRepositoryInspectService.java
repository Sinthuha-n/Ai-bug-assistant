package com.planora.bugassistant.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.config.GitHubProperties;
import com.planora.bugassistant.config.OsvProperties;
import com.planora.bugassistant.dto.CodeAnalysisResult;
import com.planora.bugassistant.dto.ComplexityScoreResult;
import com.planora.bugassistant.dto.DependencyAnalysisResult;
import com.planora.bugassistant.dto.FileSecurityReportResult;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.RepositoryMetric;
import com.planora.bugassistant.dto.SecurityDashboardResult;
import com.planora.bugassistant.dto.SecurityScanResult;
import com.planora.bugassistant.dto.VulnerabilityAnalysisResult;
import com.planora.bugassistant.exception.DraftGenerationException;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriUtils;

@Service
public class GitHubRepositoryInspectService {

    private static final Logger log = LoggerFactory.getLogger(GitHubRepositoryInspectService.class);
    private static final int MAX_FILES = 500;
    private static final int MAX_FILES_TO_READ = 60;
    private static final long MAX_SINGLE_FILE_BYTES = 100_000L;
    private static final long MAX_LOCKFILE_BYTES = 500_000L;
    private static final long MAX_TOTAL_BYTES = 1_000_000L;
    private static final long MAX_ANALYSIS_DURATION_MS = 10_000L;
    private static final Pattern OWNER_PATTERN = Pattern.compile("^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$");
    private static final Pattern REPO_PATTERN = Pattern.compile("^[A-Za-z0-9._-]+$");
    private static final Pattern COMMIT_SHA_PATTERN = Pattern.compile("^[0-9a-fA-F]{7,40}$");
    private static final Set<String> EXCLUDED_SEGMENTS = Set.of(
            "node_modules",
            "dist",
            "target",
            ".git",
            "build",
            "vendor",
            ".next",
            "out",
            "__pycache__",
            ".venv"
    );

    private final RestClient githubRestClient;
    private final GitHubProperties properties;
    private final ObjectMapper objectMapper;
    private final RepositoryMetricsAnalyzer metricsAnalyzer;
    private final ComplexityScoringService scoringService;
    private final DeepCodeAnalyzer deepCodeAnalyzer;
    private final DependencyAnalyzer dependencyAnalyzer;
    private final VulnerabilityScannerService vulnerabilityScannerService;
    private final SecurityCodeScanner securityCodeScanner;
    private final SecurityDashboardService securityDashboardService;
    private final FileSecurityReportService fileSecurityReportService;
    private final long snapshotCacheTtlSeconds;
    private final ConcurrentHashMap<String, CachedSnapshotEntry> snapshotCache = new ConcurrentHashMap<>();

    public GitHubRepositoryInspectService(
            RestClient githubRestClient,
            GitHubProperties properties,
            ObjectMapper objectMapper,
            RepositoryMetricsAnalyzer metricsAnalyzer,
            ComplexityScoringService scoringService,
            DeepCodeAnalyzer deepCodeAnalyzer,
            DependencyAnalyzer dependencyAnalyzer,
            VulnerabilityScannerService vulnerabilityScannerService,
            SecurityCodeScanner securityCodeScanner,
            SecurityDashboardService securityDashboardService,
            FileSecurityReportService fileSecurityReportService
    ) {
        this(
                githubRestClient,
                properties,
                objectMapper,
                metricsAnalyzer,
                scoringService,
                deepCodeAnalyzer,
                dependencyAnalyzer,
                vulnerabilityScannerService,
                securityCodeScanner,
                securityDashboardService,
                fileSecurityReportService,
                null
        );
    }

    @Autowired
    public GitHubRepositoryInspectService(
            RestClient githubRestClient,
            GitHubProperties properties,
            ObjectMapper objectMapper,
            RepositoryMetricsAnalyzer metricsAnalyzer,
            ComplexityScoringService scoringService,
            DeepCodeAnalyzer deepCodeAnalyzer,
            DependencyAnalyzer dependencyAnalyzer,
            VulnerabilityScannerService vulnerabilityScannerService,
            SecurityCodeScanner securityCodeScanner,
            SecurityDashboardService securityDashboardService,
            FileSecurityReportService fileSecurityReportService,
            OsvProperties osvProperties
    ) {
        this.githubRestClient = githubRestClient;
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.metricsAnalyzer = metricsAnalyzer;
        this.scoringService = scoringService;
        this.deepCodeAnalyzer = deepCodeAnalyzer;
        this.dependencyAnalyzer = dependencyAnalyzer;
        this.vulnerabilityScannerService = vulnerabilityScannerService;
        this.securityCodeScanner = securityCodeScanner;
        this.securityDashboardService = securityDashboardService;
        this.fileSecurityReportService = fileSecurityReportService;
        this.snapshotCacheTtlSeconds = osvProperties != null ? Math.max(0L, osvProperties.cacheTtlSeconds()) : 0L;
    }

    public RepositoryInspectResponse inspectRepository(String repositoryUrl) {
        return inspectRepository(repositoryUrl, null);
    }

    public RepositoryInspectResponse inspectRepository(String repositoryUrl, String requestedCommitSha) {
        OwnerRepo ownerRepo = parseAndValidateGitHubUrl(repositoryUrl);

        JsonNode repoNode = getJson("/repos/{owner}/{repo}", ownerRepo.owner(), ownerRepo.repo());
        String canonicalName = repoNode.path("full_name").asText(null);
        String defaultBranch = repoNode.path("default_branch").asText(null);

        if (canonicalName == null || canonicalName.isBlank() || defaultBranch == null || defaultBranch.isBlank()) {
            throw new DraftGenerationException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "Repository is empty or has no default branch."
            );
        }

        String commitSha;
        if (requestedCommitSha != null && !requestedCommitSha.isBlank()) {
            String trimmedSha = requestedCommitSha.trim();
            if (!COMMIT_SHA_PATTERN.matcher(trimmedSha).matches()) {
                throw new DraftGenerationException(
                        HttpStatus.BAD_REQUEST,
                        "commitSha must be a 7- to 40-character hexadecimal Git commit SHA."
                );
            }
            JsonNode commitNode = getJson(
                    "/repos/{owner}/{repo}/commits/{sha}",
                    ownerRepo.owner(),
                    ownerRepo.repo(),
                    trimmedSha
            );
            commitSha = commitNode.path("sha").asText(null);
        } else {
            JsonNode branchNode = getJson(
                    "/repos/{owner}/{repo}/branches/{branch}",
                    ownerRepo.owner(),
                    ownerRepo.repo(),
                    defaultBranch
            );
            commitSha = branchNode.path("commit").path("sha").asText(null);
        }
        if (commitSha == null || commitSha.isBlank()) {
            throw new DraftGenerationException(
                    HttpStatus.UNPROCESSABLE_ENTITY,
                    "Repository commit could not be resolved."
            );
        }

        String cacheKey = buildSnapshotCacheKey(canonicalName, commitSha);
        if (snapshotCacheTtlSeconds > 0L) {
            CachedSnapshotEntry cached = snapshotCache.get(cacheKey);
            if (cached != null && System.currentTimeMillis() < cached.expiresAtMillis()) {
                return cached.response();
            }
        }

        JsonNode treeNode = getJson(
                "/repos/{owner}/{repo}/git/trees/{sha}?recursive=1",
                ownerRepo.owner(),
                ownerRepo.repo(),
                commitSha
        );

        boolean githubTruncated = treeNode.path("truncated").asBoolean(false);
        JsonNode entriesNode = treeNode.path("tree");
        if (!entriesNode.isArray()) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_GATEWAY,
                    "GitHub returned an unexpected tree response."
            );
        }

        List<RepositoryFileEntry> files = new ArrayList<>();
        boolean appLimitReached = false;

        for (JsonNode entry : entriesNode) {
            if (!"blob".equals(entry.path("type").asText(""))) {
                continue;
            }
            String filePath = entry.path("path").asText("");
            if (filePath.isBlank() || isExcludedPath(filePath)) {
                continue;
            }
            if (files.size() >= MAX_FILES) {
                appLimitReached = true;
                break;
            }
            Long size = entry.hasNonNull("size") ? entry.get("size").asLong() : null;
            files.add(new RepositoryFileEntry(filePath, size));
        }

        boolean truncated = githubTruncated || appLimitReached;
        String truncationNotice = null;
        if (githubTruncated && appLimitReached) {
            truncationNotice = "GitHub truncated the full tree and the display is capped at " + MAX_FILES + " files.";
        } else if (githubTruncated) {
            truncationNotice = "GitHub truncated the repository tree response due to repository size.";
        } else if (appLimitReached) {
            truncationNotice = "Showing the first " + MAX_FILES + " non-generated files (application limit reached).";
        }

        Map<String, String> fileContents = new LinkedHashMap<>();
        boolean contentReadsIncomplete = readEligibleFiles(
                ownerRepo,
                commitSha,
                files,
                fileContents
        );

        List<RepositoryMetric> metrics = metricsAnalyzer.analyze(
                files,
                truncated,
                fileContents,
                contentReadsIncomplete
        );
        ComplexityScoreResult complexity = scoringService.score(commitSha, metrics);
        CodeAnalysisResult codeAnalysis = deepCodeAnalyzer.analyze(
                files,
                fileContents,
                truncated,
                contentReadsIncomplete,
                metricsAnalyzer
        );
        DependencyAnalysisResult dependencies = dependencyAnalyzer.analyze(
                files,
                fileContents,
                truncated,
                contentReadsIncomplete
        );
        VulnerabilityAnalysisResult vulnerabilities = vulnerabilityScannerService.scan(
                commitSha,
                dependencies
        );
        SecurityScanResult securityScan = securityCodeScanner.scan(
                commitSha,
                files,
                fileContents,
                truncated,
                contentReadsIncomplete,
                metricsAnalyzer
        );
        SecurityDashboardResult securityDashboard = securityDashboardService.summarize(
                commitSha,
                vulnerabilities,
                securityScan
        );
        FileSecurityReportResult fileSecurityReport = fileSecurityReportService.buildReport(
                canonicalName,
                commitSha,
                vulnerabilities,
                securityScan
        );

        String shortSha = commitSha.length() >= 7 ? commitSha.substring(0, 7) : commitSha;
        RepositoryInspectResponse response = new RepositoryInspectResponse(
                canonicalName,
                defaultBranch,
                commitSha,
                shortSha,
                files.size(),
                truncated,
                truncationNotice,
                files,
                metrics,
                complexity,
                codeAnalysis,
                dependencies,
                vulnerabilities,
                securityScan,
                securityDashboard,
                fileSecurityReport
        );
        if (snapshotCacheTtlSeconds > 0L) {
            snapshotCache.put(
                    cacheKey,
                    new CachedSnapshotEntry(response, System.currentTimeMillis() + snapshotCacheTtlSeconds * 1000L)
            );
        }
        return response;
    }

    private boolean readEligibleFiles(
            OwnerRepo ownerRepo,
            String commitSha,
            List<RepositoryFileEntry> files,
            Map<String, String> fileContents
    ) {
        if (properties.readConcurrency() <= 1) {
            return readEligibleFilesSequential(ownerRepo, commitSha, files, fileContents);
        }
        return readEligibleFilesConcurrent(ownerRepo, commitSha, files, fileContents, properties.readConcurrency());
    }

    private boolean readEligibleFilesSequential(
            OwnerRepo ownerRepo,
            String commitSha,
            List<RepositoryFileEntry> files,
            Map<String, String> fileContents
    ) {
        boolean incomplete = false;
        int filesRead = 0;
        long totalBytesRead = 0L;
        long deadlineMs = System.currentTimeMillis() + MAX_ANALYSIS_DURATION_MS;

        for (RepositoryFileEntry file : files) {
            boolean eligibleSourceOrManifest = metricsAnalyzer.isEligibleForContentRead(file.path());
            boolean supportedDependencyManifest = dependencyAnalyzer.isSupportedManifest(file.path());
            boolean supportedSecurityConfig = securityCodeScanner.isSupportedConfigOrEnvFile(file.path());
            if (!eligibleSourceOrManifest && !supportedDependencyManifest && !supportedSecurityConfig) {
                continue;
            }
            if (filesRead >= MAX_FILES_TO_READ
                    || totalBytesRead >= MAX_TOTAL_BYTES
                    || System.currentTimeMillis() >= deadlineMs) {
                incomplete = true;
                break;
            }
            long maxBytes = maxBytesForFile(file.path());
            if (file.size() != null && file.size() > maxBytes) {
                incomplete = true;
                continue;
            }

            String content = fetchRawFileContent(ownerRepo, commitSha, file.path());
            if (content == null) {
                incomplete = true;
                continue;
            }

            long byteLen = content.getBytes(StandardCharsets.UTF_8).length;
            if (byteLen > maxBytes || totalBytesRead + byteLen > MAX_TOTAL_BYTES) {
                incomplete = true;
                continue;
            }

            fileContents.put(file.path(), content);
            filesRead++;
            totalBytesRead += byteLen;
        }

        return incomplete;
    }

    private boolean readEligibleFilesConcurrent(
            OwnerRepo ownerRepo,
            String commitSha,
            List<RepositoryFileEntry> files,
            Map<String, String> fileContents,
            int readConcurrency
    ) {
        boolean incomplete = false;
        List<RepositoryFileEntry> candidates = new ArrayList<>();
        for (RepositoryFileEntry file : files) {
            boolean eligibleSourceOrManifest = metricsAnalyzer.isEligibleForContentRead(file.path());
            boolean supportedDependencyManifest = dependencyAnalyzer.isSupportedManifest(file.path());
            boolean supportedSecurityConfig = securityCodeScanner.isSupportedConfigOrEnvFile(file.path());
            if (!eligibleSourceOrManifest && !supportedDependencyManifest && !supportedSecurityConfig) {
                continue;
            }
            long maxBytes = maxBytesForFile(file.path());
            if (file.size() != null && file.size() > maxBytes) {
                incomplete = true;
                continue;
            }
            if (candidates.size() >= MAX_FILES_TO_READ) {
                incomplete = true;
                break;
            }
            candidates.add(file);
        }

        if (candidates.isEmpty()) {
            return incomplete;
        }

        int poolSize = Math.min(Math.max(1, readConcurrency), Math.min(6, candidates.size()));
        long deadlineMs = System.currentTimeMillis() + MAX_ANALYSIS_DURATION_MS;
        ExecutorService executor = Executors.newFixedThreadPool(poolSize);
        try {
            List<Future<String>> futures = new ArrayList<>(candidates.size());
            for (RepositoryFileEntry candidate : candidates) {
                Callable<String> task = () -> fetchRawFileContent(ownerRepo, commitSha, candidate.path());
                futures.add(executor.submit(task));
            }

            int filesRead = 0;
            long totalBytesRead = 0L;
            for (int i = 0; i < candidates.size(); i++) {
                RepositoryFileEntry candidate = candidates.get(i);
                long remainingMs = deadlineMs - System.currentTimeMillis();
                if (remainingMs <= 0 || filesRead >= MAX_FILES_TO_READ || totalBytesRead >= MAX_TOTAL_BYTES) {
                    incomplete = true;
                    break;
                }
                String content;
                try {
                    content = futures.get(i).get(remainingMs, TimeUnit.MILLISECONDS);
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    incomplete = true;
                    break;
                } catch (ExecutionException | TimeoutException ex) {
                    incomplete = true;
                    continue;
                }

                if (content == null) {
                    incomplete = true;
                    continue;
                }

                long maxBytes = maxBytesForFile(candidate.path());
                long byteLen = content.getBytes(StandardCharsets.UTF_8).length;
                if (byteLen > maxBytes || totalBytesRead + byteLen > MAX_TOTAL_BYTES) {
                    incomplete = true;
                    continue;
                }

                fileContents.put(candidate.path(), content);
                filesRead++;
                totalBytesRead += byteLen;
            }
        } finally {
            executor.shutdownNow();
        }

        return incomplete;
    }

    private long maxBytesForFile(String filePath) {
        return filePath.toLowerCase(Locale.ROOT).endsWith("package-lock.json")
                ? MAX_LOCKFILE_BYTES
                : MAX_SINGLE_FILE_BYTES;
    }

    private String buildSnapshotCacheKey(String canonicalName, String commitSha) {
        return canonicalName
                + "|" + commitSha
                + "|" + ComplexityScoringService.SCORING_VERSION
                + "|" + SecurityDashboardService.SCORING_VERSION
                + "|" + SecurityCodeScanner.SCANNER_VERSION;
    }

    private record CachedSnapshotEntry(RepositoryInspectResponse response, long expiresAtMillis) {}

    private String fetchRawFileContent(OwnerRepo ownerRepo, String commitSha, String filePath) {
        if (filePath.contains("?") || filePath.contains("#") || filePath.contains("..")) {
            return null;
        }

        try {
            RestClient.RequestHeadersSpec<?> spec = githubRestClient.get()
                    .uri(uriBuilder -> buildContentsUri(uriBuilder, ownerRepo, commitSha, filePath))
                    .header(HttpHeaders.ACCEPT, "application/vnd.github.raw+json")
                    .header("X-GitHub-Api-Version", "2022-11-28");

            if (properties.readToken() != null && !properties.readToken().isBlank()) {
                spec = spec.header(HttpHeaders.AUTHORIZATION, "Bearer " + properties.readToken().trim());
            }

            return spec.retrieve().body(String.class);
        } catch (RestClientException | IllegalArgumentException ex) {
            log.warn("Skipped unreadable file '{}' during snapshot metrics: {}", filePath, ex.getClass().getSimpleName());
            return null;
        }
    }

    private URI buildContentsUri(
            org.springframework.web.util.UriBuilder uriBuilder,
            OwnerRepo ownerRepo,
            String commitSha,
            String filePath
    ) {
        URI baseUri = uriBuilder
                .path("/repos/{owner}/{repo}/contents")
                .queryParam("ref", "{ref}")
                .build(ownerRepo.owner(), ownerRepo.repo(), commitSha);

        StringBuilder encodedPath = new StringBuilder();
        for (String segment : filePath.split("/")) {
            if (!segment.isEmpty()) {
                encodedPath.append('/').append(UriUtils.encodePathSegment(segment, StandardCharsets.UTF_8));
            }
        }

        String baseString = baseUri.toString();
        int queryIndex = baseString.indexOf('?');
        String pathPrefix = queryIndex >= 0 ? baseString.substring(0, queryIndex) : baseString;
        String querySuffix = queryIndex >= 0 ? baseString.substring(queryIndex) : "";
        return URI.create(pathPrefix + encodedPath + querySuffix);
    }

    static OwnerRepo parseAndValidateGitHubUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_REQUEST,
                    "repositoryUrl must not be blank."
            );
        }

        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_REQUEST,
                    "Enter a valid GitHub repository URL in https://github.com/owner/repo format."
            );
        }

        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.ROOT) : "";
        if ((!"https".equals(scheme) && !"http".equals(scheme))
                || (!"github.com".equals(host) && !"www.github.com".equals(host))
                || uri.getPort() != -1
                || uri.getUserInfo() != null
                || uri.getRawQuery() != null
                || uri.getRawFragment() != null) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_REQUEST,
                    "Only public https://github.com/owner/repo URLs are supported."
            );
        }

        String path = uri.getPath() != null ? uri.getPath() : "";
        String trimmedPath = path.replaceAll("^/+|/+$", "");
        String[] segments = trimmedPath.split("/");
        if (segments.length != 2) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_REQUEST,
                    "URL must point to a repository root (https://github.com/owner/repo), not a branch or file."
            );
        }

        String owner = segments[0];
        String repo = segments[1].endsWith(".git")
                ? segments[1].substring(0, segments[1].length() - 4)
                : segments[1];

        if (!OWNER_PATTERN.matcher(owner).matches()
                || !REPO_PATTERN.matcher(repo).matches()
                || ".".equals(repo)
                || "..".equals(repo)) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_REQUEST,
                    "Invalid GitHub owner or repository name."
            );
        }

        return new OwnerRepo(owner, repo);
    }

    static boolean isExcludedPath(String filePath) {
        String[] segments = filePath.split("/");
        for (String segment : segments) {
            if (EXCLUDED_SEGMENTS.contains(segment)) {
                return true;
            }
        }
        return false;
    }

    private JsonNode getJson(String uriTemplate, Object... uriVariables) {
        RestClient.RequestHeadersSpec<?> spec = githubRestClient.get()
                .uri(uriTemplate, uriVariables)
                .header(HttpHeaders.ACCEPT, "application/vnd.github+json")
                .header("X-GitHub-Api-Version", "2022-11-28");

        if (properties.readToken() != null && !properties.readToken().isBlank()) {
            spec = spec.header(HttpHeaders.AUTHORIZATION, "Bearer " + properties.readToken().trim());
        }

        String rawResponse;
        try {
            rawResponse = spec.retrieve().body(String.class);
        } catch (RestClientResponseException ex) {
            int statusCode = ex.getStatusCode().value();
            log.warn("GitHub inspect API returned HTTP {}", statusCode);

            if (statusCode == HttpStatus.NOT_FOUND.value()) {
                throw new DraftGenerationException(
                        HttpStatus.NOT_FOUND,
                        "Repository was not found or is not publicly accessible."
                );
            }
            if (statusCode == HttpStatus.CONFLICT.value()) {
                throw new DraftGenerationException(
                        HttpStatus.UNPROCESSABLE_ENTITY,
                        "Repository is empty and has no commits to inspect."
                );
            }
            if (statusCode == HttpStatus.TOO_MANY_REQUESTS.value()
                    || (statusCode == HttpStatus.FORBIDDEN.value() && isRateLimited(ex))) {
                throw new DraftGenerationException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "GitHub API rate limit exceeded. Please wait and try again later."
                );
            }
            if (statusCode == HttpStatus.FORBIDDEN.value()) {
                throw new DraftGenerationException(
                        HttpStatus.FORBIDDEN,
                        "GitHub denied access to this repository."
                );
            }
            throw new DraftGenerationException(
                    HttpStatus.BAD_GATEWAY,
                    "GitHub returned an error (" + statusCode + "). Please try again."
            );
        } catch (ResourceAccessException ex) {
            if (isTimeout(ex)) {
                log.warn("GitHub inspect API request timed out");
                throw new DraftGenerationException(
                        HttpStatus.GATEWAY_TIMEOUT,
                        "GitHub request timed out while inspecting the repository. Please try again.",
                        ex
                );
            }
            log.warn("Failed to reach GitHub API: {}", ex.getMessage());
            throw new DraftGenerationException(
                    HttpStatus.BAD_GATEWAY,
                    "Could not reach GitHub. Please try again.",
                    ex
            );
        }

        if (rawResponse == null || rawResponse.isBlank()) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_GATEWAY,
                    "GitHub returned an empty response."
            );
        }

        try {
            return objectMapper.readTree(rawResponse);
        } catch (JsonProcessingException ex) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_GATEWAY,
                    "GitHub returned an invalid JSON response.",
                    ex
            );
        }
    }

    private boolean isRateLimited(RestClientResponseException ex) {
        HttpHeaders headers = ex.getResponseHeaders();
        if (headers != null && "0".equals(headers.getFirst("X-RateLimit-Remaining"))) {
            return true;
        }
        String body = ex.getResponseBodyAsString();
        return body != null && body.toLowerCase(Locale.ROOT).contains("rate limit");
    }

    private boolean isTimeout(Throwable throwable) {
        Throwable current = throwable;
        while (current != null) {
            if (current instanceof SocketTimeoutException || current instanceof TimeoutException) {
                return true;
            }
            current = current.getCause();
        }
        return false;
    }

    record OwnerRepo(String owner, String repo) {
    }
}
