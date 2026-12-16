package com.chatapp.storage;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.PathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.regex.Pattern;

@Component
public class LocalFileStorage implements FileStorage {
    private static final Pattern SAFE_KEY = Pattern.compile("[a-f0-9-]{36}");
    private final Path root;

    public LocalFileStorage(@Value("${chat.storage.dir:./uploads}") String dir) throws IOException {
        this.root = Path.of(dir).toAbsolutePath().normalize();
        Files.createDirectories(root);
    }

    @Override
    public void store(String key, InputStream content) throws IOException {
        Files.copy(content, resolve(key), StandardCopyOption.REPLACE_EXISTING);
    }

    @Override
    public Resource load(String key) throws IOException {
        Path path = resolve(key);
        if (!Files.exists(path)) throw new IOException("Missing blob " + key);
        return new PathResource(path);
    }

    @Override
    public void delete(String key) throws IOException {
        Files.deleteIfExists(resolve(key));
    }

    /** Only UUID keys are accepted, which rules out path traversal. Files are sharded by key prefix. */
    private Path resolve(String key) throws IOException {
        if (key == null || !SAFE_KEY.matcher(key).matches()) throw new IOException("Invalid storage key");
        Path dir = root.resolve(key.substring(0, 2));
        Files.createDirectories(dir);
        return dir.resolve(key);
    }
}
