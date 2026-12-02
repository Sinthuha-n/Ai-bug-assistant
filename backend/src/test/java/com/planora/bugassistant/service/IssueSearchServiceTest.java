package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.planora.bugassistant.dto.SimilarIssueMatch;
import com.planora.bugassistant.dto.SimilarIssuesRequest;
import com.planora.bugassistant.dto.SimilarIssuesResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.repository.IssueRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class IssueSearchServiceTest {

    @Test
    void findSimilarIssues_usesSemanticSearchWhenPgvectorAndEmbeddingsAvailable() {
        IssueRepository repository = mock(IssueRepository.class);
        EmbeddingService embeddingService = mock(EmbeddingService.class);
        IssueSearchService service = new IssueSearchService(repository, embeddingService);

        float[] vector = new float[] {0.1f, 0.2f};
        when(repository.isPgvectorAvailable()).thenReturn(true);
        when(embeddingService.embed(any())).thenReturn(Optional.of(vector));
        when(repository.searchSemantic(eq("planora-web"), eq(vector), eq(3))).thenReturn(List.of(
                new SimilarIssueMatch("planora-web", "WEB-1", "Board refresh bug", null, 0.91)
        ));

        SimilarIssuesResponse response = service.findSimilarIssues(new SimilarIssuesRequest(
                "planora-web",
                "Task returns to To Do",
                "Refreshing resets task column",
                ""
        ));

        assertThat(response.searchMode()).isEqualTo("semantic");
        assertThat(response.matches()).hasSize(1);
        verify(repository, never()).searchFullText(any(), any(), eq(3));
    }

    @Test
    void findSimilarIssues_fallsBackToFullTextWhenEmbeddingsUnavailable() {
        IssueRepository repository = mock(IssueRepository.class);
        EmbeddingService embeddingService = mock(EmbeddingService.class);
        IssueSearchService service = new IssueSearchService(repository, embeddingService);

        when(repository.isPgvectorAvailable()).thenReturn(true);
        when(embeddingService.embed(any())).thenReturn(Optional.empty());
        when(repository.searchFullText(eq("planora-web"), any(), eq(3))).thenReturn(List.of(
                new SimilarIssueMatch("planora-web", "WEB-2", "Kanban refresh issue", null, 0.5)
        ));

        SimilarIssuesResponse response = service.findSimilarIssues(new SimilarIssuesRequest(
                "planora-web",
                "Kanban refresh issue",
                "Board loses status",
                ""
        ));

        assertThat(response.searchMode()).isEqualTo("full_text");
        assertThat(response.matches()).hasSize(1);
        verify(repository).searchFullText(eq("planora-web"), any(), eq(3));
    }

    @Test
    void findSimilarIssues_rejectsAllBlankDraftFields() {
        IssueRepository repository = mock(IssueRepository.class);
        EmbeddingService embeddingService = mock(EmbeddingService.class);
        IssueSearchService service = new IssueSearchService(repository, embeddingService);

        assertThatThrownBy(() -> service.findSimilarIssues(
                new SimilarIssuesRequest("planora-web", " ", "", null)
        ))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> assertThat(((DraftGenerationException) ex).getStatus())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
    }
}
