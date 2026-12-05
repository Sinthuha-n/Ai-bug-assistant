package com.planora.bugassistant.controller;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.planora.bugassistant.config.HostedProperties;
import com.planora.bugassistant.config.SecurityConfig;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.RepositoryMetric;
import com.planora.bugassistant.service.GitHubRepositoryInspectService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(RepositoryController.class)
@Import(SecurityConfig.class)
@EnableConfigurationProperties(HostedProperties.class)
class RepositoryControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private GitHubRepositoryInspectService inspectService;

    @Test
    void inspectRepository_returnsSnapshot() throws Exception {
        when(inspectService.inspectRepository("https://github.com/octocat/Hello-World"))
                .thenReturn(new RepositoryInspectResponse(
                        "octocat/Hello-World",
                        "main",
                        "abc123456789",
                        "abc1234",
                        1,
                        false,
                        null,
                        List.of(new RepositoryFileEntry("README.md", 512L)),
                        List.of(new RepositoryMetric("source_files", "Source Files", 1, "MEASURED", "files", "ok", List.of("README.md"))),
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null
                ));

        mockMvc.perform(post("/api/repositories/inspect")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"repositoryUrl\":\"https://github.com/octocat/Hello-World\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repository").value("octocat/Hello-World"))
                .andExpect(jsonPath("$.shortSha").value("abc1234"))
                .andExpect(jsonPath("$.files[0].path").value("README.md"));
    }

    @Test
    void inspectRepository_allowsLocalViteOriginInLocalMode() throws Exception {
        when(inspectService.inspectRepository("https://github.com/Sinthuha-n/Ai-bug-assistant"))
                .thenReturn(new RepositoryInspectResponse(
                        "Sinthuha-n/Ai-bug-assistant",
                        "main",
                        "abc123456789",
                        "abc1234",
                        1,
                        false,
                        null,
                        List.of(new RepositoryFileEntry("README.md", 512L)),
                        List.of(),
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null
                ));

        mockMvc.perform(post("/api/repositories/inspect")
                        .header("Origin", "http://localhost:5173")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"repositoryUrl\":\"https://github.com/Sinthuha-n/Ai-bug-assistant\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repository").value("Sinthuha-n/Ai-bug-assistant"));
    }

    @Test
    void inspectRepository_returnsBadRequestForBlankUrl() throws Exception {
        mockMvc.perform(post("/api/repositories/inspect")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"repositoryUrl\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("repositoryUrl must not be blank"));

        verifyNoInteractions(inspectService);
    }
}
