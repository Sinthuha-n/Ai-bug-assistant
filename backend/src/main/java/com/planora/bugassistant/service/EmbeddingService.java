package com.planora.bugassistant.service;

import java.util.Optional;

public interface EmbeddingService {

    Optional<float[]> embed(String text);
}
