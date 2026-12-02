using Applications.Contracts;
using Domain.Entities;

namespace Applications.Abstractions;

public interface ICandidateService
{
    Task<PagedResult<CandidateSummaryResponse>> GetPageAsync(
        string? search,
        CandidateLevel? level,
        ApplicationStage? stage,
        int page,
        int pageSize,
        CancellationToken cancellationToken = default);

    Task<CandidateResponse?> GetByIdAsync(long id, CancellationToken cancellationToken = default);
    Task<CandidateResponse> CreateAsync(CreateCandidateRequest request, CancellationToken cancellationToken = default);
    Task<CandidateResponse?> UpdateAsync(long id, CandidateWriteRequest request, CancellationToken cancellationToken = default);
    Task<bool> DeleteAsync(long id, CancellationToken cancellationToken = default);
    Task<ApplicationResponse?> SubmitToJobAsync(long candidateId, SubmitToJobRequest request, CancellationToken cancellationToken = default);

    /// <summary>Stores (or replaces) the candidate's resume. Returns null when the candidate isn't visible.</summary>
    Task<CandidateResponse?> UploadResumeAsync(long candidateId, Stream content, string? fileName, CancellationToken cancellationToken = default);

    /// <summary>Opens the candidate's resume, or null when the candidate isn't visible or has none.</summary>
    Task<ResumeDownload?> GetResumeAsync(long candidateId, CancellationToken cancellationToken = default);

    /// <summary>Removes the candidate's resume. Returns null when the candidate isn't visible.</summary>
    Task<CandidateResponse?> RemoveResumeAsync(long candidateId, CancellationToken cancellationToken = default);
}

public interface IApplicationService
{
    Task<IReadOnlyList<ApplicationResponse>?> GetForJobAsync(long jobId, CancellationToken cancellationToken = default);
    Task<ApplicationResponse?> GetByIdAsync(long id, CancellationToken cancellationToken = default);
    Task<ApplicationResponse?> ScreenAsync(long id, ScreeningDecisionRequest request, CancellationToken cancellationToken = default);
    Task<ApplicationResponse?> ScheduleInterviewAsync(long id, ScheduleInterviewRequest request, CancellationToken cancellationToken = default);
    Task<ApplicationResponse?> SetJoiningDateAsync(long id, JoiningDateRequest request, CancellationToken cancellationToken = default);
    Task<ApplicationResponse?> RecordJoiningAsync(long id, JoiningOutcomeRequest request, CancellationToken cancellationToken = default);
    Task<ApplicationResponse?> RecordOutcomeAsync(long id, InterviewOutcomeRequest request, CancellationToken cancellationToken = default);
    /// <summary>Takes a candidate off one job's pipeline. The candidate and their other applications are kept.</summary>
    Task<bool> RemoveAsync(long id, CancellationToken cancellationToken = default);
    Task<JobCandidateExport?> GetJobExportAsync(long jobId, JobExportFilter filter, CancellationToken cancellationToken = default);
    Task<PipelineInsightsResponse> GetInsightsAsync(int days, CancellationToken cancellationToken = default);
    Task<PipelineStatsResponse> GetStatsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default);
}
