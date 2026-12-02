namespace Repository.Storage;

/// <summary>The "ResumeStorage" configuration section.</summary>
public sealed class ResumeStorageOptions
{
    public const string SectionName = "ResumeStorage";

    /// <summary>
    /// Storage account connection string. A secret: keep it in user-secrets locally and in the
    /// App Service settings (ResumeStorage__ConnectionString) or Key Vault in Azure.
    /// "UseDevelopmentStorage=true" targets the local Azurite emulator.
    /// </summary>
    public string? ConnectionString { get; set; }

    /// <summary>
    /// Alternative to a connection string: the blob endpoint, e.g. https://account.blob.core.windows.net.
    /// The app then signs in with its managed identity (or your Azure CLI login locally), which needs
    /// the "Storage Blob Data Contributor" role on the account.
    /// </summary>
    public string? ServiceUri { get; set; }

    public string ContainerName { get; set; } = "candidate-resumes";

    /// <summary>Largest resume accepted, in KB (1024 = 1 MB). The API accepts at most 10 MB per request.</summary>
    public int MaxFileSizeKb { get; set; } = Applications.Contracts.ResumeSettings.DefaultMaxFileSizeKb;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(ConnectionString) || !string.IsNullOrWhiteSpace(ServiceUri);
}
