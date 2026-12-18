package io.vidmark.integrations.api;

public interface ObjectStoragePort {

    void put(String key, byte[] content, String contentType);

    byte[] get(String key);

    void delete(String key);
}
