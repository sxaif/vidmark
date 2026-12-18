package io.vidmark.integrations.api;

import java.net.URI;

public interface OAuthProviderPort {

    URI authorizationUri(String state, String codeChallenge);
}
