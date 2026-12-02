using System.ComponentModel.DataAnnotations;
using Applications.Abstractions;
using Applications.Contracts;
using Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace API.Controllers;

[ApiController]
[Authorize(Roles = RoleNames.Staff)]
[Route("api/candidates")]
public sealed class CandidatesController(ICandidateService candidateService) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType(typeof(PagedResult<CandidateSummaryResponse>), StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<CandidateSummaryResponse>>> GetPage(
        [FromQuery, StringLength(200)] string? search,
        [FromQuery] CandidateLevel? level,
        [FromQuery] ApplicationStage? stage,
        [FromQuery, Range(1, 1_000_000)] int page = 1,
        [FromQuery, Range(1, 100)] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        return Ok(await candidateService.GetPageAsync(search, level, stage, page, pageSize, cancellationToken));
    }

    [HttpGet("{id:long}")]
    [ProducesResponseType(typeof(CandidateResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CandidateResponse>> GetById(long id, CancellationToken cancellationToken)
    {
        var candidate = await candidateService.GetByIdAsync(id, cancellationToken);
        return candidate is null ? NotFound() : Ok(candidate);
    }

    [HttpPost]
    [ProducesResponseType(typeof(CandidateResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<CandidateResponse>> Create(
        [FromBody] CreateCandidateRequest request,
        CancellationToken cancellationToken)
    {
        var candidate = await candidateService.CreateAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetById), new { id = candidate.Id }, candidate);
    }

    [HttpPut("{id:long}")]
    [ProducesResponseType(typeof(CandidateResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<CandidateResponse>> Update(
        long id,
        [FromBody] CandidateWriteRequest request,
        CancellationToken cancellationToken)
    {
        var candidate = await candidateService.UpdateAsync(id, request, cancellationToken);
        return candidate is null ? NotFound() : Ok(candidate);
    }

    [HttpDelete("{id:long}")]
    [Authorize(Roles = RoleNames.Admin)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(long id, CancellationToken cancellationToken)
    {
        return await candidateService.DeleteAsync(id, cancellationToken) ? NoContent() : NotFound();
    }

    /// <summary>
    /// Uploads or replaces the candidate's resume: a PDF or Word document (.pdf, .doc, .docx) of at most
    /// ResumeStorage:MaxFileSizeKb (1 MB by default). Send it as multipart/form-data in a field named "file".
    /// </summary>
    [HttpPut("{id:long}/resume")]
    [Consumes("multipart/form-data")]
    // Transport ceiling, above any sensible MaxFileSizeKb; the service enforces the configured limit with a clear message.
    [RequestSizeLimit(10 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 10 * 1024 * 1024)]
    [ProducesResponseType(typeof(CandidateResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<CandidateResponse>> UploadResume(
        long id,
        [FromForm] ResumeUploadForm form,
        CancellationToken cancellationToken)
    {
        if (form.File is null)
        {
            ModelState.AddModelError("file", "Choose a resume file to upload.");
            return ValidationProblem(ModelState);
        }

        await using var content = form.File.OpenReadStream();
        var candidate = await candidateService.UploadResumeAsync(id, content, form.File.FileName, cancellationToken);
        return candidate is null ? NotFound() : Ok(candidate);
    }

    /// <summary>Downloads the candidate's resume.</summary>
    [HttpGet("{id:long}/resume")]
    [ProducesResponseType(typeof(FileStreamResult), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DownloadResume(long id, CancellationToken cancellationToken)
    {
        var resume = await candidateService.GetResumeAsync(id, cancellationToken);
        return resume is null ? NotFound() : File(resume.Content, resume.ContentType, resume.FileName);
    }

    /// <summary>Removes the candidate's resume.</summary>
    [HttpDelete("{id:long}/resume")]
    [ProducesResponseType(typeof(CandidateResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CandidateResponse>> RemoveResume(long id, CancellationToken cancellationToken)
    {
        var candidate = await candidateService.RemoveResumeAsync(id, cancellationToken);
        return candidate is null ? NotFound() : Ok(candidate);
    }

    [HttpPost("{id:long}/applications")]
    [ProducesResponseType(typeof(ApplicationResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ApplicationResponse>> SubmitToJob(
        long id,
        [FromBody] SubmitToJobRequest request,
        CancellationToken cancellationToken)
    {
        var application = await candidateService.SubmitToJobAsync(id, request, cancellationToken);
        return application is null
            ? NotFound()
            : CreatedAtAction(
                nameof(ApplicationsController.GetById),
                "Applications",
                new { id = application.Id },
                application);
    }
}

/// <summary>The multipart form for a resume upload.</summary>
public sealed class ResumeUploadForm
{
    /// <summary>The resume file (.pdf, .doc or .docx).</summary>
    public IFormFile? File { get; set; }
}
