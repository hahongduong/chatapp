package com.chatapp.controller;

import com.chatapp.dto.ApiDtos.AttachmentDto;
import com.chatapp.service.FileService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.Duration;

@Tag(name = "Files")
@RestController
@RequestMapping("/api/files")
public class FileController {
    private final FileService files;

    public FileController(FileService files) { this.files = files; }

    @Operation(summary = "Upload an image or file (max 10 MB). Use the returned id as attachmentId when sending.")
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<AttachmentDto> upload(@RequestPart("file") MultipartFile file, Authentication auth) {
        return ResponseEntity.status(HttpStatus.CREATED).body(files.upload(file, auth));
    }

    /**
     * Public by capability URL (random UUID) so that &lt;img&gt; tags work without auth headers.
     * Non-images are always served as downloads with nosniff to prevent stored XSS.
     */
    @GetMapping("/{id}")
    public ResponseEntity<Resource> download(@PathVariable String id) {
        FileService.Download download = files.download(id);
        boolean inline = download.metadata().isImage();
        ContentDisposition disposition = (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(download.metadata().getOriginalName(), StandardCharsets.UTF_8).build();
        return ResponseEntity.ok()
                .contentType(inline ? MediaType.parseMediaType(download.metadata().getContentType()) : MediaType.APPLICATION_OCTET_STREAM)
                .contentLength(download.metadata().getSize())
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .header("Content-Security-Policy", "default-src 'none'; sandbox")
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePrivate().immutable())
                .body(download.resource());
    }
}
