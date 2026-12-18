package io.vidmark.app.web;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Operational endpoint. This is intentionally not part of the normative OpenAPI contract.
 */
@RestController
@RequestMapping("/api/v1/meta")
public class MetaController {

    private final String version;

    public MetaController(@Value("${vidmark.version:0.1.0}") String version) {
        this.version = version;
    }

    @GetMapping("/version")
    public MetaVersion version() {
        return new MetaVersion("vidmark", version, "v1");
    }
}
