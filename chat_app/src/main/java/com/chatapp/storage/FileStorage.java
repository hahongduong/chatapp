package com.chatapp.storage;

import org.springframework.core.io.Resource;

import java.io.IOException;
import java.io.InputStream;

/** Blob storage abstraction. The local implementation can be replaced by S3/GCS without touching services. */
public interface FileStorage {
    void store(String key, InputStream content) throws IOException;

    Resource load(String key) throws IOException;

    void delete(String key) throws IOException;
}
