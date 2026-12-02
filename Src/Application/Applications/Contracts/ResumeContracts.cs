namespace Applications.Contracts;

/// <summary>Limits for resume uploads, from the "ResumeStorage" configuration section.</summary>
public sealed class ResumeSettings
{
    /// <summary>1 MB.</summary>
    public const int DefaultMaxFileSizeKb = 1024;

    public int MaxFileSizeKb { get; init; } = DefaultMaxFileSizeKb;

    public long MaxFileSizeBytes => MaxFileSizeKb * 1024L;
}

/// <summary>Details of a candidate's uploaded resume.</summary>
public sealed record ResumeResponse(string FileName, string ContentType, long SizeBytes, DateTimeOffset UploadedAt);

/// <summary>A resume opened for download. The caller disposes <see cref="Content"/>.</summary>
public sealed record ResumeDownload(Stream Content, string FileName, string ContentType);
