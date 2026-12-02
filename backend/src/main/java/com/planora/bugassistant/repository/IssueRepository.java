package com.planora.bugassistant.repository;

import com.planora.bugassistant.dto.IssueImportItem;
import com.planora.bugassistant.dto.SimilarIssueMatch;
import jakarta.annotation.PostConstruct;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class IssueRepository {

    private static final Logger log = LoggerFactory.getLogger(IssueRepository.class);
    private static final Pattern WORD_PATTERN = Pattern.compile("[a-zA-Z0-9]{2,}");

    private final JdbcTemplate jdbcTemplate;
    private volatile boolean pgvectorAvailable;

    public IssueRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @PostConstruct
    void initPgvector() {
        try {
            jdbcTemplate.execute("CREATE EXTENSION IF NOT EXISTS vector");
            jdbcTemplate.execute("ALTER TABLE issues ADD COLUMN IF NOT EXISTS embedding vector(1536)");
            pgvectorAvailable = true;
            log.info("pgvector extension is enabled for semantic issue search");
        } catch (DataAccessException ex) {
            pgvectorAvailable = false;
            log.info("pgvector extension not available; using PostgreSQL full-text search");
        }
    }

    public boolean isPgvectorAvailable() {
        return pgvectorAvailable;
    }

    public void upsertIssue(IssueImportItem item, float[] embedding) {
        String normalizedUrl = item.url() != null && !item.url().isBlank() ? item.url().trim() : null;

        jdbcTemplate.update(
                """
                INSERT INTO issues (project_id, issue_id, title, description, url, updated_at)
                VALUES (?, ?, ?, ?, ?, NOW())
                ON CONFLICT (project_id, issue_id) DO UPDATE SET
                    title = EXCLUDED.title,
                    description = EXCLUDED.description,
                    url = EXCLUDED.url,
                    updated_at = NOW()
                """,
                item.projectId().trim(),
                item.issueId().trim(),
                item.title().trim(),
                item.description().trim(),
                normalizedUrl
        );

        if (pgvectorAvailable && embedding != null) {
            jdbcTemplate.update(
                    "UPDATE issues SET embedding = ?::vector WHERE project_id = ? AND issue_id = ?",
                    toVectorLiteral(embedding),
                    item.projectId().trim(),
                    item.issueId().trim()
            );
        }
    }

    public List<String> listProjects() {
        return jdbcTemplate.queryForList(
                "SELECT DISTINCT project_id FROM issues ORDER BY project_id",
                String.class
        );
    }

    public List<SimilarIssueMatch> searchFullText(String projectId, String queryText, int limit) {
        String tsQuery = buildOrTsQuery(queryText);
        if (tsQuery.isEmpty()) {
            return List.of();
        }

        return jdbcTemplate.query(
                """
                SELECT project_id,
                       issue_id,
                       title,
                       url,
                       ts_rank(
                           to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, '')),
                           to_tsquery('english', ?)
                       ) AS score
                FROM issues
                WHERE project_id = ?
                  AND to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))
                      @@ to_tsquery('english', ?)
                ORDER BY score DESC, updated_at DESC
                LIMIT ?
                """,
                (rs, rowNum) -> new SimilarIssueMatch(
                        rs.getString("project_id"),
                        rs.getString("issue_id"),
                        rs.getString("title"),
                        rs.getString("url"),
                        rs.getDouble("score")
                ),
                tsQuery,
                projectId.trim(),
                tsQuery,
                limit
        );
    }

    public List<SimilarIssueMatch> searchSemantic(String projectId, float[] queryEmbedding, int limit) {
        if (!pgvectorAvailable || queryEmbedding == null) {
            return List.of();
        }

        String vectorLiteral = toVectorLiteral(queryEmbedding);
        return jdbcTemplate.query(
                """
                SELECT project_id,
                       issue_id,
                       title,
                       url,
                       1 - (embedding <=> ?::vector) AS score
                FROM issues
                WHERE project_id = ?
                  AND embedding IS NOT NULL
                ORDER BY embedding <=> ?::vector ASC
                LIMIT ?
                """,
                (rs, rowNum) -> new SimilarIssueMatch(
                        rs.getString("project_id"),
                        rs.getString("issue_id"),
                        rs.getString("title"),
                        rs.getString("url"),
                        rs.getDouble("score")
                ),
                vectorLiteral,
                projectId.trim(),
                vectorLiteral,
                limit
        );
    }

    static String buildOrTsQuery(String queryText) {
        if (queryText == null || queryText.isBlank()) {
            return "";
        }
        Matcher matcher = WORD_PATTERN.matcher(queryText);
        List<String> tokens = new ArrayList<>();
        while (matcher.find()) {
            String token = matcher.group().toLowerCase();
            if (!tokens.contains(token)) {
                tokens.add(token);
            }
            if (tokens.size() >= 25) {
                break;
            }
        }
        return String.join(" | ", tokens);
    }

    static String toVectorLiteral(float[] vector) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < vector.length; i++) {
            if (i > 0) {
                sb.append(',');
            }
            sb.append(vector[i]);
        }
        sb.append(']');
        return sb.toString();
    }
}
