using Applications.Abstractions;
using Applications.Exceptions;
using Azure;
using Azure.Identity;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;

namespace Repository.Storage;

/// <summary>Keeps resumes in a private Azure Blob Storage container. Files are only reachable through the API.</summary>
public sealed class AzureBlobResumeStorage : IResumeStorage
{
    private readonly BlobContainerClient? _container;
    private readonly SemaphoreSlim _createLock = new(1, 1);
    private volatile bool _containerReady;

    public AzureBlobResumeStorage(ResumeStorageOptions options)
    {
        if (!string.IsNullOrWhiteSpace(options.ConnectionString))
        {
            _container = new BlobContainerClient(options.ConnectionString, options.ContainerName);
        }
        else if (!string.IsNullOrWhiteSpace(options.ServiceUri))
        {
            var service = new BlobServiceClient(new Uri(options.ServiceUri), new DefaultAzureCredential());
            _container = service.GetBlobContainerClient(options.ContainerName);
        }
    }

    public async Task UploadAsync(string blobName, Stream content, string contentType, CancellationToken cancellationToken = default)
    {
        var container = await GetContainerAsync(cancellationToken);
        await container.GetBlobClient(blobName).UploadAsync(
            content,
            new BlobUploadOptions { HttpHeaders = new BlobHttpHeaders { ContentType = contentType } },
            cancellationToken);
    }

    public async Task<Stream?> OpenReadAsync(string blobName, CancellationToken cancellationToken = default)
    {
        var container = await GetContainerAsync(cancellationToken);
        try
        {
            var download = await container.GetBlobClient(blobName).DownloadStreamingAsync(cancellationToken: cancellationToken);
            return download.Value.Content;
        }
        catch (RequestFailedException exception) when (exception.Status == 404)
        {
            return null;
        }
    }

    public async Task DeleteAsync(string blobName, CancellationToken cancellationToken = default)
    {
        var container = await GetContainerAsync(cancellationToken);
        await container.GetBlobClient(blobName).DeleteIfExistsAsync(cancellationToken: cancellationToken);
    }

    /// <summary>Creates the container (private, no anonymous access) the first time it's needed.</summary>
    private async Task<BlobContainerClient> GetContainerAsync(CancellationToken cancellationToken)
    {
        if (_container is null)
        {
            throw new ResumeStorageNotConfiguredException();
        }

        if (!_containerReady)
        {
            await _createLock.WaitAsync(cancellationToken);
            try
            {
                if (!_containerReady)
                {
                    await _container.CreateIfNotExistsAsync(PublicAccessType.None, cancellationToken: cancellationToken);
                    _containerReady = true;
                }
            }
            finally
            {
                _createLock.Release();
            }
        }

        return _container;
    }
}
