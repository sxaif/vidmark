package io.vidmark.shared.api;

import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Authenticated caller identity derived from a validated access token.
 */
public record AuthPrincipal(
        UUID userId,
        UUID sessionId,
        ClientType clientType,
        Set<String> scopes,
        int tokenVersion
) {

    public AuthPrincipal {
        Objects.requireNonNull(userId, "userId");
        Objects.requireNonNull(sessionId, "sessionId");
        Objects.requireNonNull(clientType, "clientType");
        scopes = scopes == null ? Set.of() : Set.copyOf(scopes);
    }

    public boolean hasScope(String scope) {
        return scopes.contains(scope);
    }
}
