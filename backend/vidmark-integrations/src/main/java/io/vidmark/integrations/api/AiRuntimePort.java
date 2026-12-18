package io.vidmark.integrations.api;

/**
 * Requests cancellation of an in-flight AI runtime session.
 */
public interface AiRuntimePort {

    void requestCancellation(String sessionId);
}
