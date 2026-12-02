namespace Applications.Exceptions;

public sealed class ResumeStorageNotConfiguredException() : Exception(
    "Resume storage is not configured. Set ResumeStorage:ConnectionString or ResumeStorage:ServiceUri in the app settings.");
