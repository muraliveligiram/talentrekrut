using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Applications.Contracts;
using Xunit;

namespace IntegrationTests;

public sealed partial class CandidateTests
{
    private static readonly byte[] PdfHeader = Encoding.ASCII.GetBytes("%PDF-1.7\n");
    private static readonly byte[] DocxHeader = [0x50, 0x4B, 0x03, 0x04];

    /// <summary>A file of exactly <paramref name="size"/> bytes that starts with the given signature.</summary>
    private static byte[] FileOf(byte[] signature, int size)
    {
        var bytes = new byte[size];
        Random.Shared.NextBytes(bytes);
        signature.CopyTo(bytes, 0);
        return bytes;
    }

    private static MultipartFormDataContent Upload(byte[] content, string fileName, string contentType = "application/octet-stream")
    {
        var file = new ByteArrayContent(content);
        file.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        return new MultipartFormDataContent { { file, "file", fileName } };
    }

    private static async Task<string?> FileError(HttpResponseMessage response)
    {
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        return problem.TryGetProperty("errors", out var errors) && errors.TryGetProperty("file", out var messages)
            ? messages[0].GetString()
            : null;
    }

    [Fact]
    public async Task Recruiter_uploads_downloads_replaces_and_removes_a_resume()
    {
        await using var env = await Env.CreateAsync();
        var candidate = await env.CreateCandidateAsync(env.Recruiter, "Resume Rani", "rani@mail.test", "9000000101", jobId: null);
        Assert.Null(candidate.Resume);

        // Upload a 1 MB PDF: exactly at the limit.
        var pdf = FileOf(PdfHeader, 1024 * 1024);
        var uploaded = await env.Recruiter.PutAsync($"/api/candidates/{candidate.Id}/resume", Upload(pdf, @"C:\Users\rani\Rani Resume.pdf"));
        Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        var withResume = (await uploaded.Content.ReadFromJsonAsync<CandidateResponse>(Json))!;
        Assert.NotNull(withResume.Resume);
        Assert.Equal("Rani Resume.pdf", withResume.Resume.FileName);
        Assert.Equal("application/pdf", withResume.Resume.ContentType);
        Assert.Equal(pdf.Length, withResume.Resume.SizeBytes);
        var firstBlob = Assert.Single(env.Resumes.Blobs);
        Assert.StartsWith($"candidates/{candidate.Id}/", firstBlob.Key);
        Assert.EndsWith(".pdf", firstBlob.Key);

        // The profile reports it, and the download returns the same bytes and name.
        var profile = await env.GetAsync<CandidateResponse>(env.Admin, $"/api/candidates/{candidate.Id}");
        Assert.Equal("Rani Resume.pdf", profile.Resume?.FileName);
        var download = await env.Recruiter.GetAsync($"/api/candidates/{candidate.Id}/resume");
        Assert.Equal(HttpStatusCode.OK, download.StatusCode);
        Assert.Equal("application/pdf", download.Content.Headers.ContentType?.MediaType);
        Assert.Equal("Rani Resume.pdf", download.Content.Headers.ContentDisposition?.FileNameStar);
        Assert.Equal(pdf, await download.Content.ReadAsByteArrayAsync());

        // The candidate list says which candidates have a resume, for its download button.
        var listed = await env.GetAsync<PagedResult<CandidateSummaryResponse>>(env.Recruiter, "/api/candidates?search=Resume%20Rani");
        Assert.Equal("Rani Resume.pdf", Assert.Single(listed.Items).ResumeFileName);

        // Replacing stores a new blob and deletes the old one.
        var docx = FileOf(DocxHeader, 50 * 1024);
        var replaced = await env.Admin.PutAsync($"/api/candidates/{candidate.Id}/resume", Upload(docx, "rani.docx"));
        Assert.Equal(HttpStatusCode.OK, replaced.StatusCode);
        var secondBlob = Assert.Single(env.Resumes.Blobs);
        Assert.NotEqual(firstBlob.Key, secondBlob.Key);
        Assert.Equal("application/vnd.openxmlformats-officedocument.wordprocessingml.document", secondBlob.Value.ContentType);

        // Removing clears the profile and the blob.
        var removed = await env.Send(env.Recruiter, HttpMethod.Delete, $"/api/candidates/{candidate.Id}/resume");
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        Assert.Null((await removed.Content.ReadFromJsonAsync<CandidateResponse>(Json))!.Resume);
        Assert.Empty(env.Resumes.Blobs);
        Assert.Equal(HttpStatusCode.NotFound, (await env.Recruiter.GetAsync($"/api/candidates/{candidate.Id}/resume")).StatusCode);
        listed = await env.GetAsync<PagedResult<CandidateSummaryResponse>>(env.Recruiter, "/api/candidates?search=Resume%20Rani");
        Assert.Null(Assert.Single(listed.Items).ResumeFileName);
    }

    [Fact]
    public async Task Resume_uploads_are_checked_for_size_type_and_content()
    {
        await using var env = await Env.CreateAsync();
        var candidate = await env.CreateCandidateAsync(env.Admin, "Checked", "checked@mail.test", "9000000102", jobId: null);
        var url = $"/api/candidates/{candidate.Id}/resume";

        var tooBig = await env.Admin.PutAsync(url, Upload(FileOf(PdfHeader, 1024 * 1024 + 1), "big.pdf"));
        Assert.Equal(HttpStatusCode.BadRequest, tooBig.StatusCode);
        Assert.Equal("The resume must be 1 MB or smaller.", await FileError(tooBig));

        var wrongType = await env.Admin.PutAsync(url, Upload(FileOf(PdfHeader, 1024), "photo.png"));
        Assert.Equal(HttpStatusCode.BadRequest, wrongType.StatusCode);
        Assert.Contains("PDF or Word", await FileError(wrongType));

        // An executable renamed to .pdf is rejected by its content.
        var disguised = await env.Admin.PutAsync(url, Upload(FileOf("MZ"u8.ToArray(), 1024), "resume.pdf"));
        Assert.Equal(HttpStatusCode.BadRequest, disguised.StatusCode);
        Assert.Equal("The file isn't a valid PDF document.", await FileError(disguised));

        var empty = await env.Admin.PutAsync(url, Upload([], "empty.pdf"));
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);

        var missing = await env.Admin.PutAsync(url, new MultipartFormDataContent());
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);

        Assert.Empty(env.Resumes.Blobs);
        Assert.Null((await env.GetAsync<CandidateResponse>(env.Admin, $"/api/candidates/{candidate.Id}")).Resume);
    }

    [Fact]
    public async Task Resumes_follow_candidate_visibility_and_need_configured_storage()
    {
        await using var env = await Env.CreateAsync();
        // The admin's candidate isn't on any of the recruiter's jobs, so the recruiter can't see it.
        var hidden = await env.CreateCandidateAsync(env.Admin, "Hidden", "hidden.resume@mail.test", "9000000103", jobId: null);
        var pdf = FileOf(PdfHeader, 2048);

        Assert.Equal(HttpStatusCode.NotFound,
            (await env.Recruiter.PutAsync($"/api/candidates/{hidden.Id}/resume", Upload(pdf, "cv.pdf"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await env.Anonymous().PutAsync($"/api/candidates/{hidden.Id}/resume", Upload(pdf, "cv.pdf"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await env.Admin.PutAsync("/api/candidates/999999/resume", Upload(pdf, "cv.pdf"))).StatusCode);

        env.Resumes.Configured = false;
        var unavailable = await env.Admin.PutAsync($"/api/candidates/{hidden.Id}/resume", Upload(pdf, "cv.pdf"));
        Assert.Equal(HttpStatusCode.ServiceUnavailable, unavailable.StatusCode);
        Assert.Contains("Resume storage is not configured", await unavailable.Content.ReadAsStringAsync());
    }
}
