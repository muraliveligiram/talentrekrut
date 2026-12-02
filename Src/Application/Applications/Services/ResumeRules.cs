using FluentValidation;
using FluentValidation.Results;

namespace Applications.Services;

/// <summary>Which resume files are accepted, checked by extension and by the file's leading bytes.</summary>
public static class ResumeRules
{
    private sealed record FileType(string ContentType, byte[] Signature);

    // PDF starts with "%PDF"; .docx is a zip ("PK\x03\x04"); legacy .doc is an OLE compound file.
    private static readonly Dictionary<string, FileType> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = new("application/pdf", "%PDF"u8.ToArray()),
        [".docx"] = new("application/vnd.openxmlformats-officedocument.wordprocessingml.document", [0x50, 0x4B, 0x03, 0x04]),
        [".doc"] = new("application/msword", [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]),
    };

    public static string AllowedExtensions => string.Join(", ", Allowed.Keys);

    /// <summary>
    /// Validates the upload and returns its content type and a cleaned-up file name.
    /// Throws <see cref="ValidationException"/> (reported as 400) when the file is not acceptable.
    /// </summary>
    public static (string ContentType, string FileName, string Extension) Validate(
        string? fileName,
        ReadOnlySpan<byte> content,
        long maxBytes)
    {
        var name = CleanFileName(fileName);
        var extension = Path.GetExtension(name);
        if (content.Length == 0)
        {
            throw Invalid("The resume file is empty.");
        }

        if (content.Length > maxBytes)
        {
            throw Invalid($"The resume must be {FormatSize(maxBytes)} or smaller.");
        }

        if (!Allowed.TryGetValue(extension, out var type))
        {
            throw Invalid("Upload the resume as a PDF or Word document (.pdf, .doc or .docx).");
        }

        if (!content.StartsWith(type.Signature))
        {
            throw Invalid($"The file isn't a valid {extension.TrimStart('.').ToUpperInvariant()} document.");
        }

        return (type.ContentType, name, extension.ToLowerInvariant());
    }

    /// <summary>Keeps only the file name part, without control characters, at most 150 characters.</summary>
    private static string CleanFileName(string? fileName)
    {
        var name = Path.GetFileName((fileName ?? string.Empty).Replace('\\', '/'));
        name = new string(name.Where(character => !char.IsControl(character) && character is not ('"' or '/')).ToArray()).Trim();
        if (name.Length > 150)
        {
            var extension = Path.GetExtension(name);
            name = name[..(150 - extension.Length)] + extension;
        }

        return string.IsNullOrWhiteSpace(Path.GetFileNameWithoutExtension(name)) ? $"resume{Path.GetExtension(name)}" : name;
    }

    /// <summary>"1 MB", "1.5 MB", "200 KB".</summary>
    public static string FormatSize(long bytes) =>
        bytes >= 1024 * 1024
            ? $"{(bytes / (1024d * 1024)).ToString("0.#", System.Globalization.CultureInfo.InvariantCulture)} MB"
            : $"{bytes / 1024} KB";

    private static ValidationException Invalid(string message) =>
        new([new ValidationFailure("file", message)]);
}
