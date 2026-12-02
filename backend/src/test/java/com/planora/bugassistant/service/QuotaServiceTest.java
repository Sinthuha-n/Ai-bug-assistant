package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.planora.bugassistant.config.HostedProperties;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.repository.QuotaRepository;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.TestingAuthenticationToken;

class QuotaServiceTest {

    @Test
    void executeWithQuota_allowsWithinLimitAndThrows429WhenExhausted() {
        HostedProperties properties = new HostedProperties(true, 2, List.of(), false, List.of());
        QuotaRepository repository = mock(QuotaRepository.class);
        QuotaService quotaService = new QuotaService(properties, repository);
        TestingAuthenticationToken auth = new TestingAuthenticationToken("user-123", null);
        auth.setAuthenticated(true);

        when(repository.tryConsumeDailyQuota("user-123", 2)).thenReturn(true, true, false);

        assertThat(quotaService.executeWithQuota(auth, "draft", () -> "ok-1")).isEqualTo("ok-1");
        assertThat(quotaService.executeWithQuota(auth, "refine", () -> "ok-2")).isEqualTo("ok-2");

        assertThatThrownBy(() -> quotaService.executeWithQuota(auth, "draft", () -> "blocked"))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> {
                    DraftGenerationException dge = (DraftGenerationException) ex;
                    assertThat(dge.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
                    assertThat(dge.getMessage()).contains("Daily AI request limit (2) reached");
                });

        verify(repository).recordEvent("user-123", "draft", "SUCCESS");
        verify(repository).recordEvent("user-123", "refine", "SUCCESS");
        verify(repository).recordEvent("user-123", "draft", "QUOTA_EXCEEDED");
    }
}
