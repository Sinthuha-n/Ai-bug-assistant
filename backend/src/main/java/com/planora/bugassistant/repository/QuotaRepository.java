package com.planora.bugassistant.repository;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class QuotaRepository {

    private final JdbcTemplate jdbcTemplate;

    public QuotaRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public boolean tryConsumeDailyQuota(String userId, int dailyQuota) {
        List<Integer> counts = jdbcTemplate.queryForList(
                """
                INSERT INTO user_daily_quotas (user_id, quota_date, request_count, updated_at)
                VALUES (?, CURRENT_DATE, 1, NOW())
                ON CONFLICT (user_id, quota_date) DO UPDATE
                SET request_count = user_daily_quotas.request_count + 1,
                    updated_at = NOW()
                WHERE user_daily_quotas.request_count < ?
                RETURNING request_count
                """,
                Integer.class,
                userId,
                dailyQuota
        );
        return !counts.isEmpty();
    }

    public void recordEvent(String userId, String endpoint, String outcome) {
        jdbcTemplate.update(
                """
                INSERT INTO ai_request_events (user_id, endpoint, outcome, created_at)
                VALUES (?, ?, ?, NOW())
                """,
                userId,
                endpoint,
                outcome
        );
    }
}
