package com.planora.bugassistant.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.dto.DependencyAnalysisResult;
import com.planora.bugassistant.dto.DependencyEntry;
import com.planora.bugassistant.dto.DependencyEvidence;
import com.planora.bugassistant.dto.ParseFailureEntry;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import org.springframework.stereotype.Component;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

@Component
public class DependencyAnalyzer {

    private static final String ECOSYSTEM_NPM = "npm";
    private static final String ECOSYSTEM_MAVEN = "Maven";

    private static final String RELATION_DIRECT = "DIRECT";
    private static final String RELATION_TRANSITIVE = "TRANSITIVE";
    private static final String RELATION_UNKNOWN = "UNKNOWN";

    private static final String SCOPE_RUNTIME = "RUNTIME";
    private static final String SCOPE_DEV = "DEV";
    private static final String SCOPE_UNKNOWN = "UNKNOWN";

    private static final Set<String> SUPPORTED_MANIFESTS = Set.of(
            "package.json",
            "package-lock.json",
            "pom.xml"
    );

    private static final Set<String> UNSUPPORTED_MANIFESTS = Set.of(
            "yarn.lock",
            "pnpm-lock.yaml",
            "bun.lockb",
            "npm-shrinkwrap.json",
            "build.gradle",
            "build.gradle.kts",
            "settings.gradle",
            "settings.gradle.kts",
            "requirements.txt",
            "pipfile",
            "pyproject.toml",
            "poetry.lock",
            "go.mod",
            "cargo.toml",
            "gemfile",
            "composer.json"
    );

    private static final Pattern MAVEN_PROPERTY_PATTERN = Pattern.compile("\\$\\{([^}]+)}");

    private final ObjectMapper objectMapper;

    public DependencyAnalyzer(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public boolean isSupportedManifest(String path) {
        return SUPPORTED_MANIFESTS.contains(fileName(path).toLowerCase(Locale.ROOT));
    }

    public DependencyAnalysisResult analyze(
            List<RepositoryFileEntry> files,
            Map<String, String> fileContents,
            boolean treeTruncated,
            boolean contentReadsIncomplete
    ) {
        List<String> manifestPaths = new ArrayList<>();
        List<String> unsupportedFormats = new ArrayList<>();

        for (RepositoryFileEntry file : files) {
            String path = file.path();
            String name = fileName(path).toLowerCase(Locale.ROOT);
            if (SUPPORTED_MANIFESTS.contains(name)) {
                manifestPaths.add(path);
            } else if (UNSUPPORTED_MANIFESTS.contains(name)) {
                unsupportedFormats.add(path);
            }
        }

        if (manifestPaths.isEmpty()) {
            String status = treeTruncated ? "PARTIAL" : "NOT_MEASURED";
            String note = unsupportedFormats.isEmpty()
                    ? "No supported dependency manifests (package.json, package-lock.json, pom.xml) found in snapshot."
                    : "No supported dependency manifests found. Detected unsupported format(s): "
                            + String.join(", ", unsupportedFormats) + ".";
            return new DependencyAnalysisResult(
                    status,
                    note,
                    0, 0, 0, 0, 0, 0,
                    Map.of(),
                    List.of(),
                    List.copyOf(unsupportedFormats),
                    List.of(),
                    List.of()
            );
        }

        List<ParseFailureEntry> parseFailures = new ArrayList<>();
        List<String> parsedManifests = new ArrayList<>();
        List<RawObservation> rawObservations = new ArrayList<>();

        // Track direct npm declarations per module directory so package-lock.json can distinguish direct vs transitive.
        Map<String, Map<String, String>> npmDirectScopesByModule = new HashMap<>();

        List<String> packageJsonPaths = new ArrayList<>();
        List<String> packageLockPaths = new ArrayList<>();
        List<String> pomXmlPaths = new ArrayList<>();

        for (String path : manifestPaths) {
            String name = fileName(path).toLowerCase(Locale.ROOT);
            switch (name) {
                case "package.json" -> packageJsonPaths.add(path);
                case "package-lock.json" -> packageLockPaths.add(path);
                case "pom.xml" -> pomXmlPaths.add(path);
                default -> { }
            }
        }

        for (String path : packageJsonPaths) {
            String content = fileContents.get(path);
            if (content == null) {
                parseFailures.add(new ParseFailureEntry(path, "Manifest could not be read (size limit or fetch error)."));
                continue;
            }
            parsePackageJson(path, content, rawObservations, npmDirectScopesByModule, parsedManifests, parseFailures);
        }

        for (String path : packageLockPaths) {
            String content = fileContents.get(path);
            if (content == null) {
                parseFailures.add(new ParseFailureEntry(path, "Lockfile could not be read (size limit or fetch error)."));
                continue;
            }
            parsePackageLockJson(path, content, rawObservations, npmDirectScopesByModule, parsedManifests, parseFailures);
        }

        for (String path : pomXmlPaths) {
            String content = fileContents.get(path);
            if (content == null) {
                parseFailures.add(new ParseFailureEntry(path, "Manifest could not be read (size limit or fetch error)."));
                continue;
            }
            parsePomXml(path, content, rawObservations, parsedManifests, parseFailures);
        }

        List<DependencyEntry> dependencies = deduplicateObservations(rawObservations);

        int directCount = 0;
        int transitiveCount = 0;
        int runtimeCount = 0;
        int devCount = 0;
        int unresolvedVersionCount = 0;
        Map<String, Integer> ecosystemCounts = new LinkedHashMap<>();

        for (DependencyEntry dep : dependencies) {
            ecosystemCounts.merge(dep.ecosystem(), 1, Integer::sum);
            if (RELATION_DIRECT.equals(dep.relation())) {
                directCount++;
            } else if (RELATION_TRANSITIVE.equals(dep.relation())) {
                transitiveCount++;
            }
            if (SCOPE_RUNTIME.equals(dep.scope())) {
                runtimeCount++;
            } else if (SCOPE_DEV.equals(dep.scope())) {
                devCount++;
            }
            if (!dep.versionResolved()) {
                unresolvedVersionCount++;
            }
        }

        boolean partial = treeTruncated || contentReadsIncomplete || !parseFailures.isEmpty();
        String status;
        if (parsedManifests.isEmpty()) {
            status = !parseFailures.isEmpty() ? "PARTIAL" : "NOT_MEASURED";
        } else {
            status = partial ? "PARTIAL" : "MEASURED";
        }

        String note = buildNote(
                parsedManifests.size(),
                manifestPaths.size(),
                dependencies.size(),
                unresolvedVersionCount,
                unsupportedFormats,
                parseFailures
        );

        return new DependencyAnalysisResult(
                status,
                note,
                dependencies.size(),
                directCount,
                transitiveCount,
                runtimeCount,
                devCount,
                unresolvedVersionCount,
                ecosystemCounts,
                List.copyOf(parsedManifests),
                List.copyOf(unsupportedFormats),
                List.copyOf(parseFailures),
                dependencies
        );
    }

    private void parsePackageJson(
            String path,
            String content,
            List<RawObservation> observations,
            Map<String, Map<String, String>> npmDirectScopesByModule,
            List<String> parsedManifests,
            List<ParseFailureEntry> parseFailures
    ) {
        JsonNode root;
        try {
            root = objectMapper.readTree(content);
        } catch (Exception ex) {
            parseFailures.add(new ParseFailureEntry(path, "Malformed JSON in package.json."));
            return;
        }
        if (root == null || !root.isObject()) {
            parseFailures.add(new ParseFailureEntry(path, "package.json root must be a JSON object."));
            return;
        }

        parsedManifests.add(path);
        String moduleDir = parentDir(path);
        Map<String, String> directScopes = npmDirectScopesByModule.computeIfAbsent(moduleDir, k -> new LinkedHashMap<>());

        collectPackageJsonSection(root.path("dependencies"), path, moduleDir, SCOPE_RUNTIME, observations, directScopes);
        collectPackageJsonSection(root.path("devDependencies"), path, moduleDir, SCOPE_DEV, observations, directScopes);
        collectPackageJsonSection(root.path("optionalDependencies"), path, moduleDir, SCOPE_RUNTIME, observations, directScopes);
        collectPackageJsonSection(root.path("peerDependencies"), path, moduleDir, SCOPE_RUNTIME, observations, directScopes);
    }

    private void collectPackageJsonSection(
            JsonNode section,
            String sourceFile,
            String moduleDir,
            String scope,
            List<RawObservation> observations,
            Map<String, String> directScopes
    ) {
        if (!section.isObject()) {
            return;
        }
        Iterator<Map.Entry<String, JsonNode>> fields = section.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> entry = fields.next();
            String pkgName = entry.getKey();
            if (pkgName == null || pkgName.isBlank()) {
                continue;
            }
            String declared = entry.getValue().isTextual() ? normalizeBlank(entry.getValue().asText()) : null;
            directScopes.putIfAbsent(pkgName, scope);
            observations.add(new RawObservation(
                    ECOSYSTEM_NPM,
                    pkgName.trim(),
                    moduleDir,
                    sourceFile,
                    declared,
                    null,
                    RELATION_DIRECT,
                    scope
            ));
        }
    }

    private void parsePackageLockJson(
            String path,
            String content,
            List<RawObservation> observations,
            Map<String, Map<String, String>> npmDirectScopesByModule,
            List<String> parsedManifests,
            List<ParseFailureEntry> parseFailures
    ) {
        JsonNode root;
        try {
            root = objectMapper.readTree(content);
        } catch (Exception ex) {
            parseFailures.add(new ParseFailureEntry(path, "Malformed JSON in package-lock.json."));
            return;
        }
        if (root == null || !root.isObject()) {
            parseFailures.add(new ParseFailureEntry(path, "package-lock.json root must be a JSON object."));
            return;
        }

        String moduleDir = parentDir(path);
        Map<String, String> directScopes = npmDirectScopesByModule.getOrDefault(moduleDir, Map.of());

        JsonNode packagesNode = root.path("packages");
        JsonNode dependenciesNode = root.path("dependencies");

        if (packagesNode.isObject()) {
            parsedManifests.add(path);
            Iterator<Map.Entry<String, JsonNode>> fields = packagesNode.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                String pkgKey = entry.getKey();
                JsonNode pkgInfo = entry.getValue();
                if (pkgKey == null || pkgKey.isEmpty() || !pkgInfo.isObject()) {
                    continue;
                }
                if (pkgInfo.path("link").asBoolean(false)) {
                    continue;
                }
                String pkgName = extractPackageNameFromLockKey(pkgKey);
                if (pkgName == null || pkgName.isBlank()) {
                    continue;
                }
                String resolvedVersion = pkgInfo.has("version") && pkgInfo.get("version").isTextual()
                        ? normalizeBlank(pkgInfo.get("version").asText())
                        : null;
                boolean isDev = pkgInfo.path("dev").asBoolean(false)
                        || pkgInfo.path("devOptional").asBoolean(false);
                String scope = isDev ? SCOPE_DEV : SCOPE_RUNTIME;
                boolean isTopLevel = pkgKey.equals("node_modules/" + pkgName);
                String relation;
                if (!isTopLevel) {
                    relation = RELATION_TRANSITIVE;
                } else if (directScopes.containsKey(pkgName)) {
                    relation = RELATION_DIRECT;
                    scope = directScopes.get(pkgName);
                } else if (!directScopes.isEmpty()) {
                    relation = RELATION_TRANSITIVE;
                } else {
                    relation = RELATION_UNKNOWN;
                }

                observations.add(new RawObservation(
                        ECOSYSTEM_NPM,
                        pkgName,
                        moduleDir,
                        path,
                        null,
                        resolvedVersion,
                        relation,
                        scope
                ));
            }
        } else if (dependenciesNode.isObject()) {
            parsedManifests.add(path);
            collectLockfileV1Dependencies(dependenciesNode, path, moduleDir, 0, directScopes, observations);
        } else {
            parseFailures.add(new ParseFailureEntry(path, "Unsupported or empty package-lock.json structure."));
        }
    }

    private void collectLockfileV1Dependencies(
            JsonNode dependenciesNode,
            String sourceFile,
            String moduleDir,
            int depth,
            Map<String, String> directScopes,
            List<RawObservation> observations
    ) {
        Iterator<Map.Entry<String, JsonNode>> fields = dependenciesNode.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> entry = fields.next();
            String pkgName = entry.getKey();
            JsonNode depInfo = entry.getValue();
            if (pkgName == null || pkgName.isBlank() || !depInfo.isObject()) {
                continue;
            }
            String resolvedVersion = depInfo.has("version") && depInfo.get("version").isTextual()
                    ? normalizeBlank(depInfo.get("version").asText())
                    : null;
            boolean isDev = depInfo.path("dev").asBoolean(false);
            String scope = isDev ? SCOPE_DEV : SCOPE_RUNTIME;
            String relation;
            if (depth > 0) {
                relation = RELATION_TRANSITIVE;
            } else if (directScopes.containsKey(pkgName)) {
                relation = RELATION_DIRECT;
                scope = directScopes.get(pkgName);
            } else if (!directScopes.isEmpty()) {
                relation = RELATION_TRANSITIVE;
            } else {
                relation = RELATION_UNKNOWN;
            }

            observations.add(new RawObservation(
                    ECOSYSTEM_NPM,
                    pkgName.trim(),
                    moduleDir,
                    sourceFile,
                    null,
                    resolvedVersion,
                    relation,
                    scope
            ));

            JsonNode nested = depInfo.path("dependencies");
            if (nested.isObject()) {
                collectLockfileV1Dependencies(nested, sourceFile, moduleDir, depth + 1, directScopes, observations);
            }
        }
    }

    private void parsePomXml(
            String path,
            String content,
            List<RawObservation> observations,
            List<String> parsedManifests,
            List<ParseFailureEntry> parseFailures
    ) {
        Document doc;
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.setXIncludeAware(false);
            factory.setExpandEntityReferences(false);
            DocumentBuilder builder = factory.newDocumentBuilder();
            builder.setErrorHandler(null);
            doc = builder.parse(new InputSource(new StringReader(content)));
        } catch (Exception ex) {
            parseFailures.add(new ParseFailureEntry(path, "Malformed XML in pom.xml."));
            return;
        }

        Element root = doc.getDocumentElement();
        if (root == null || !"project".equals(localTagName(root))) {
            parseFailures.add(new ParseFailureEntry(path, "pom.xml root element must be <project>."));
            return;
        }

        parsedManifests.add(path);
        String moduleDir = parentDir(path);
        Map<String, String> properties = extractMavenProperties(root);
        Map<String, String> managedVersions = extractMavenManagedVersions(root, properties);

        Element dependenciesEl = findDirectChildElement(root, "dependencies");
        if (dependenciesEl == null) {
            return;
        }

        NodeList children = dependenciesEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (!(node instanceof Element depEl) || !"dependency".equals(localTagName(depEl))) {
                continue;
            }
            String groupId = childText(depEl, "groupId");
            String artifactId = childText(depEl, "artifactId");
            if (groupId == null || artifactId == null) {
                continue;
            }
            String coord = groupId + ":" + artifactId;
            String rawVersion = childText(depEl, "version");
            String declaredVersion = rawVersion;
            String resolvedVersion = null;

            if (rawVersion != null) {
                String substituted = resolveMavenProperties(rawVersion, properties);
                if (!substituted.contains("${") && !isMavenVersionRange(substituted)) {
                    resolvedVersion = substituted;
                }
            } else if (managedVersions.containsKey(coord)) {
                String managed = managedVersions.get(coord);
                declaredVersion = managed;
                if (!managed.contains("${") && !isMavenVersionRange(managed)) {
                    resolvedVersion = managed;
                }
            }

            String rawScope = childText(depEl, "scope");
            String scope = "test".equalsIgnoreCase(rawScope) ? SCOPE_DEV : SCOPE_RUNTIME;

            observations.add(new RawObservation(
                    ECOSYSTEM_MAVEN,
                    coord,
                    moduleDir,
                    path,
                    declaredVersion,
                    resolvedVersion,
                    RELATION_DIRECT,
                    scope
            ));
        }
    }

    private List<DependencyEntry> deduplicateObservations(List<RawObservation> observations) {
        // Propagate single resolved version from lockfile within the same (ecosystem, moduleDir, name)
        Map<ModulePkgKey, Set<String>> resolvedByModulePkg = new HashMap<>();
        for (RawObservation obs : observations) {
            if (obs.resolvedVersion() != null) {
                resolvedByModulePkg
                        .computeIfAbsent(new ModulePkgKey(obs.ecosystem(), obs.moduleDir(), obs.name()), k -> new HashSet<>())
                        .add(obs.resolvedVersion());
            }
        }

        Map<DedupeKey, List<RawObservation>> grouped = new LinkedHashMap<>();
        for (RawObservation obs : observations) {
            String effectiveResolved = obs.resolvedVersion();
            if (effectiveResolved == null) {
                Set<String> moduleResolved = resolvedByModulePkg.get(
                        new ModulePkgKey(obs.ecosystem(), obs.moduleDir(), obs.name())
                );
                if (moduleResolved != null && moduleResolved.size() == 1) {
                    effectiveResolved = moduleResolved.iterator().next();
                }
            }
            DedupeKey key = new DedupeKey(
                    obs.ecosystem(),
                    obs.name(),
                    effectiveResolved != null ? effectiveResolved : ""
            );
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(obs);
        }

        List<DependencyEntry> result = new ArrayList<>(grouped.size());
        for (Map.Entry<DedupeKey, List<RawObservation>> entry : grouped.entrySet()) {
            DedupeKey key = entry.getKey();
            List<RawObservation> group = entry.getValue();

            String resolvedVersion = key.resolvedVersion().isEmpty() ? null : key.resolvedVersion();
            Set<String> declaredVersions = new LinkedHashSet<>();
            List<DependencyEvidence> evidenceList = new ArrayList<>();

            String bestRelation = RELATION_UNKNOWN;
            String bestScope = SCOPE_UNKNOWN;

            for (RawObservation obs : group) {
                if (obs.declaredVersion() != null) {
                    declaredVersions.add(obs.declaredVersion());
                }
                bestRelation = mergeRelation(bestRelation, obs.relation());
                bestScope = mergeScope(bestScope, obs.scope());

                evidenceList.add(new DependencyEvidence(
                        obs.sourceFile(),
                        obs.declaredVersion(),
                        obs.resolvedVersion() != null ? obs.resolvedVersion() : resolvedVersion,
                        obs.relation(),
                        obs.scope()
                ));
            }

            String declaredVersion = declaredVersions.isEmpty() ? null : String.join(", ", declaredVersions);
            result.add(new DependencyEntry(
                    key.name(),
                    key.ecosystem(),
                    declaredVersion,
                    resolvedVersion,
                    resolvedVersion != null,
                    bestRelation,
                    bestScope,
                    List.copyOf(evidenceList)
            ));
        }

        result.sort(Comparator
                .comparing((DependencyEntry d) -> relationRank(d.relation()))
                .thenComparing(DependencyEntry::ecosystem)
                .thenComparing(DependencyEntry::name, String.CASE_INSENSITIVE_ORDER)
                .thenComparing(d -> d.resolvedVersion() != null ? d.resolvedVersion() : ""));

        return List.copyOf(result);
    }

    private static int relationRank(String relation) {
        return switch (relation) {
            case RELATION_DIRECT -> 0;
            case RELATION_TRANSITIVE -> 1;
            default -> 2;
        };
    }

    private static String mergeRelation(String current, String incoming) {
        if (RELATION_DIRECT.equals(current) || RELATION_DIRECT.equals(incoming)) {
            return RELATION_DIRECT;
        }
        if (RELATION_TRANSITIVE.equals(current) || RELATION_TRANSITIVE.equals(incoming)) {
            return RELATION_TRANSITIVE;
        }
        return RELATION_UNKNOWN;
    }

    private static String mergeScope(String current, String incoming) {
        if (SCOPE_RUNTIME.equals(current) || SCOPE_RUNTIME.equals(incoming)) {
            return SCOPE_RUNTIME;
        }
        if (SCOPE_DEV.equals(current) || SCOPE_DEV.equals(incoming)) {
            return SCOPE_DEV;
        }
        return SCOPE_UNKNOWN;
    }

    private static Map<String, String> extractMavenProperties(Element root) {
        Map<String, String> props = new HashMap<>();
        String projectVersion = childText(root, "version");
        Element parentEl = findDirectChildElement(root, "parent");
        String parentVersion = parentEl != null ? childText(parentEl, "version") : null;
        if (projectVersion != null) {
            props.put("project.version", projectVersion);
        } else if (parentVersion != null) {
            props.put("project.version", parentVersion);
        }
        if (parentVersion != null) {
            props.put("project.parent.version", parentVersion);
        }

        Element propsEl = findDirectChildElement(root, "properties");
        if (propsEl != null) {
            NodeList children = propsEl.getChildNodes();
            for (int i = 0; i < children.getLength(); i++) {
                Node node = children.item(i);
                if (node instanceof Element el) {
                    String value = normalizeBlank(el.getTextContent());
                    if (value != null) {
                        props.put(localTagName(el), value);
                    }
                }
            }
        }
        return props;
    }

    private static Map<String, String> extractMavenManagedVersions(Element root, Map<String, String> properties) {
        Map<String, String> managed = new HashMap<>();
        Element depMgmtEl = findDirectChildElement(root, "dependencyManagement");
        if (depMgmtEl == null) {
            return managed;
        }
        Element depsEl = findDirectChildElement(depMgmtEl, "dependencies");
        if (depsEl == null) {
            return managed;
        }
        NodeList children = depsEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (!(node instanceof Element depEl) || !"dependency".equals(localTagName(depEl))) {
                continue;
            }
            String groupId = childText(depEl, "groupId");
            String artifactId = childText(depEl, "artifactId");
            String version = childText(depEl, "version");
            if (groupId != null && artifactId != null && version != null) {
                managed.put(groupId + ":" + artifactId, resolveMavenProperties(version, properties));
            }
        }
        return managed;
    }

    private static String resolveMavenProperties(String value, Map<String, String> properties) {
        String current = value;
        for (int pass = 0; pass < 3; pass++) {
            Matcher matcher = MAVEN_PROPERTY_PATTERN.matcher(current);
            StringBuilder sb = new StringBuilder();
            boolean changed = false;
            while (matcher.find()) {
                String propName = matcher.group(1);
                String propValue = properties.get(propName);
                if (propValue != null) {
                    matcher.appendReplacement(sb, Matcher.quoteReplacement(propValue));
                    changed = true;
                } else {
                    matcher.appendReplacement(sb, Matcher.quoteReplacement(matcher.group(0)));
                }
            }
            matcher.appendTail(sb);
            current = sb.toString();
            if (!changed) {
                break;
            }
        }
        return current;
    }

    private static boolean isMavenVersionRange(String version) {
        return version.startsWith("[") || version.startsWith("(");
    }

    private static Element findDirectChildElement(Element parent, String tagName) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (node instanceof Element el && tagName.equals(localTagName(el))) {
                return el;
            }
        }
        return null;
    }

    private static String childText(Element parent, String tagName) {
        Element el = findDirectChildElement(parent, tagName);
        return el != null ? normalizeBlank(el.getTextContent()) : null;
    }

    private static String localTagName(Element el) {
        String local = el.getLocalName();
        return local != null ? local : el.getTagName();
    }

    private static String extractPackageNameFromLockKey(String key) {
        int idx = key.lastIndexOf("node_modules/");
        if (idx < 0) {
            return null;
        }
        String name = key.substring(idx + "node_modules/".length());
        return name.isBlank() ? null : name;
    }

    private static String buildNote(
            int parsedCount,
            int totalManifests,
            int totalDeps,
            int unresolvedCount,
            List<String> unsupportedFormats,
            List<ParseFailureEntry> parseFailures
    ) {
        StringBuilder sb = new StringBuilder();
        sb.append("Parsed ").append(parsedCount).append(" of ").append(totalManifests)
                .append(" supported manifest(s), detecting ").append(totalDeps).append(" unique package(s).");
        if (unresolvedCount > 0) {
            sb.append(" ").append(unresolvedCount).append(" package(s) have unresolved versions.");
        }
        if (!parseFailures.isEmpty()) {
            sb.append(" ").append(parseFailures.size()).append(" manifest(s) failed to parse or could not be read.");
        }
        if (!unsupportedFormats.isEmpty()) {
            sb.append(" Unsupported manifest format(s) detected: ").append(String.join(", ", unsupportedFormats)).append(".");
        }
        return sb.toString();
    }

    private static String fileName(String path) {
        int slash = path.lastIndexOf('/');
        return slash >= 0 ? path.substring(slash + 1) : path;
    }

    private static String parentDir(String path) {
        int slash = path.lastIndexOf('/');
        return slash >= 0 ? path.substring(0, slash) : "";
    }

    private static String normalizeBlank(String text) {
        if (text == null) {
            return null;
        }
        String trimmed = text.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private record RawObservation(
            String ecosystem,
            String name,
            String moduleDir,
            String sourceFile,
            String declaredVersion,
            String resolvedVersion,
            String relation,
            String scope
    ) {
    }

    private record ModulePkgKey(String ecosystem, String moduleDir, String name) {
    }

    private record DedupeKey(String ecosystem, String name, String resolvedVersion) {
    }
}
