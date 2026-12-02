package com.planora.bugassistant.exception;

import org.springframework.http.HttpStatus;

public class DraftGenerationException extends RuntimeException {

    private final HttpStatus status;

    public DraftGenerationException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public DraftGenerationException(HttpStatus status, String message, Throwable cause) {
        super(message, cause);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
