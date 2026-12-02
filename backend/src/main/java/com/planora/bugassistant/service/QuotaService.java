package com.planora.bugassistant.service;

import com.planora.bugassistant.config.HostedProperties;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.repository.QuotaRepository;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

@Service
public class QuotaService {

    private static final Logger log = LoggerFactory.getLogger(QuotaService.class);

    private final HostedProperties hostedProperties;
    private final QuotaRepository quotaRepository;

    public QuotaService(HostedProperties hostedProperties, QuotaRepository quotaRepository) {
        this.hostedProperties = hostedProperties;
        this.quotaRepository = quotaRepository;
    }

    public <T> T executeWithQuota(Authentication authentication, String endpoint, Supplier<T> action) {
        if (!hostedProperties.enabled()) {
            return action.get();
        }

        if (authentication == null || !authentication.isAuthenticated() || authentication.getName() == null) {
            throw new DraftGenerationException(HttpStatus.UNAUTHORIZED, "Authentication is required.");
        }

        String userId = authentication.getName();
        int dailyLimit = hostedProperties.dailyQuota() > 0 ? hostedProperties.dailyQuota() : 10;

        if (!quotaRepository.tryConsumeDailyQuota(userId, dailyLimit)) {
            quotaRepository.recordEvent(userId, endpoint, "QUOTA_EXCEEDED");
            log.info("Daily quota reached for endpoint={}", endpoint);
            throw new DraftGenerationException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "Daily AI request limit (" + dailyLimit + ") reached. Please try again tomorrow."
            );
        }

        try {
            T result = action.get();
            quotaRepository.recordEvent(userId, endpoint, "SUCCESS");
            return result;
        } catch (RuntimeException ex) {
            quotaRepository.recordEvent(userId, endpoint, "FAILED");
            throw ex;
        }
    }
}
