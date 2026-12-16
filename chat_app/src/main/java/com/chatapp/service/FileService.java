package com.chatapp.service;

import com.chatapp.dto.ApiDtos.AttachmentDto;
import com.chatapp.entity.StoredFile;
import com.chatapp.entity.User;
import com.chatapp.exception.BadRequestException;
import com.chatapp.exception.ResourceNotFoundException;
import com.chatapp.mapper.DtoMapper;
import com.chatapp.repository.StoredFileRepository;
import com.chatapp.storage.FileStorage;
import com.chatapp.support.RateLimiter;
import org.springframework.core.io.Resource;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Duration;
import java.util.UUID;

@Service
public class FileService {
    public static final long MAX_BYTES = 10L * 1024 * 1024;

    private final StoredFileRepository files;
    private final FileStorage storage;
    private final CurrentUserService current;
    private final DtoMapper mapper;
    private final RateLimiter rateLimiter;

    public FileService(StoredFileRepository files, FileStorage storage, CurrentUserService current, DtoMapper mapper, RateLimiter rateLimiter) {
        this.files = files;
        this.storage = storage;
        this.current = current;
        this.mapper = mapper;
        this.rateLimiter = rateLimiter;
    }

    public record Download(StoredFile metadata, Resource resource) {}

    @Transactional
    public AttachmentDto upload(MultipartFile file, Authentication auth) {
        User owner = current.get(auth);
        rateLimiter.acquire("upload:" + owner.getId(), 20, Duration.ofMinutes(1), "Too many uploads. Please wait a moment.");
        if (file == null || file.isEmpty()) throw new BadRequestException("Choose a file to upload.");
        if (file.getSize() > MAX_BYTES) throw new BadRequestException("Files must be 10 MB or smaller.");

        StoredFile meta = new StoredFile();
        meta.setId(UUID.randomUUID().toString());
        meta.setOwner(owner);
        meta.setOriginalName(cleanName(file.getOriginalFilename()));
        meta.setContentType(cleanType(file.getContentType()));
        meta.setSize(file.getSize());
        try (InputStream in = file.getInputStream()) {
            storage.store(meta.getId(), in);
        } catch (IOException e) {
            throw new UncheckedIOException("Could not store upload", e);
        }
        return mapper.attachment(files.save(meta));
    }

    @Transactional(readOnly = true)
    public Download download(String id) {
        StoredFile meta = files.findById(id).orElseThrow(() -> new ResourceNotFoundException("File not found."));
        try {
            return new Download(meta, storage.load(id));
        } catch (IOException e) {
            throw new ResourceNotFoundException("File not found.");
        }
    }

    private static String cleanName(String raw) {
        String name = raw == null ? "file" : raw.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1).replaceAll("[\\r\\n\"]", "").trim();
        if (name.isEmpty()) name = "file";
        return name.length() > 200 ? name.substring(name.length() - 200) : name;
    }

    private static String cleanType(String raw) {
        if (raw == null || !raw.matches("[\\w.+-]+/[\\w.+-]+")) return "application/octet-stream";
        return raw.toLowerCase();
    }
}
