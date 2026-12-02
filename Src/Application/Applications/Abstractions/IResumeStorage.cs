namespace Applications.Abstractions;

/// <summary>Stores candidate resume files (Azure Blob Storage in production).</summary>
public interface IResumeStorage
{
    Task UploadAsync(string blobName, Stream content, string contentType, CancellationToken cancellationToken = default);

    /// <summary>Opens a stored file for reading, or returns null when it no longer exists.</summary>
    Task<Stream?> OpenReadAsync(string blobName, CancellationToken cancellationToken = default);

    /// <summary>Deletes a stored file. Does nothing when it doesn't exist.</summary>
    Task DeleteAsync(string blobName, CancellationToken cancellationToken = default);
}
