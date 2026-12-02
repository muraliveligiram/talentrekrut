using System.Collections.Concurrent;
using Applications.Abstractions;
using Applications.Exceptions;

namespace IntegrationTests;

/// <summary>In-memory replacement for blob storage in integration tests.</summary>
public sealed class InMemoryResumeStorage : IResumeStorage
{
    public ConcurrentDictionary<string, (byte[] Content, string ContentType)> Blobs { get; } = new();

    /// <summary>When false, every call behaves as if no storage account is configured.</summary>
    public bool Configured { get; set; } = true;

    public async Task UploadAsync(string blobName, Stream content, string contentType, CancellationToken cancellationToken = default)
    {
        EnsureConfigured();
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, cancellationToken);
        Blobs[blobName] = (buffer.ToArray(), contentType);
    }

    public Task<Stream?> OpenReadAsync(string blobName, CancellationToken cancellationToken = default)
    {
        EnsureConfigured();
        return Task.FromResult<Stream?>(Blobs.TryGetValue(blobName, out var blob) ? new MemoryStream(blob.Content) : null);
    }

    public Task DeleteAsync(string blobName, CancellationToken cancellationToken = default)
    {
        EnsureConfigured();
        Blobs.TryRemove(blobName, out _);
        return Task.CompletedTask;
    }

    private void EnsureConfigured()
    {
        if (!Configured) throw new ResumeStorageNotConfiguredException();
    }
}
