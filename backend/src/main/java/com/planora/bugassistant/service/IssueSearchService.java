package com.planora.bugassistant.service;

import com.planora.bugassistant.dto.IssueImportItem;
import com.planora.bugassistant.dto.IssueImportRequest;
import com.planora.bugassistant.dto.IssueImportResponse;
import com.planora.bugassistant.dto.SimilarIssueMatch;
import com.planora.bugassistant.dto.SimilarIssuesRequest;
import com.planora.bugassistant.dto.SimilarIssuesResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.repository.IssueRepository;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class IssueSearchService {

    private static final int MAX_SUGGESTIONS = 3;

    private final IssueRepository issueRepository;
    private final EmbeddingService embeddingService;

    public IssueSearchService(IssueRepository issueRepository, EmbeddingService embeddingService) {
        this.issueRepository = issueRepository;
        this.embeddingService = embeddingService;
    }

    public IssueImportResponse importIssues(IssueImportRequest request) {
        int imported = 0;
        int embedded = 0;

        for (IssueImportItem item : request.issues()) {
            float[] embedding = null;
            if (issueRepository.isPgvectorAvailable()) {
                Optional<float[]> maybeEmbedding = embeddingService.embed(
                        item.title().trim() + "\n" + item.description().trim()
                );
                if (maybeEmbedding.isPresent()) {
                    embedding = maybeEmbedding.get();
                    embedded++;
                }
            }
            issueRepository.upsertIssue(item, embedding);
            imported++;
        }

        return new IssueImportResponse(imported, embedded);
    }

    public List<String> listProjects() {
        return issueRepository.listProjects();
    }

    public SimilarIssuesResponse findSimilarIssues(SimilarIssuesRequest request) {
        String queryText = Stream.of(request.title(), request.actualBehaviour(), request.expectedBehaviour())
                .filter(part -> part != null && !part.isBlank())
                .map(String::trim)
                .collect(Collectors.joining("\n"));

        if (queryText.isBlank()) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_REQUEST,
                    "At least one of title, actualBehaviour, or expectedBehaviour must not be blank."
            );
        }

        if (issueRepository.isPgvectorAvailable()) {
            Optional<float[]> queryEmbedding = embeddingService.embed(queryText);
            if (queryEmbedding.isPresent()) {
                List<SimilarIssueMatch> semanticMatches = issueRepository.searchSemantic(
                        request.projectId(),
                        queryEmbedding.get(),
                        MAX_SUGGESTIONS
                );
                if (!semanticMatches.isEmpty()) {
                    return new SimilarIssuesResponse("semantic", semanticMatches);
                }
            }
        }

        List<SimilarIssueMatch> fullTextMatches = issueRepository.searchFullText(
                request.projectId(),
                queryText,
                MAX_SUGGESTIONS
        );
        return new SimilarIssuesResponse("full_text", fullTextMatches);
    }
}
