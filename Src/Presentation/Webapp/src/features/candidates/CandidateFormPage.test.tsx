import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CandidateFormPage } from './CandidateFormPage'

const mocks = vi.hoisted(() => ({ mutate: vi.fn(), uploadResume: vi.fn(), removeResume: vi.fn() }))

vi.mock('./useCandidates', () => ({
  useCandidate: () => ({ data: undefined, isLoading: false, isError: false }),
  useSaveCandidate: () => ({ mutate: mocks.mutate, isPending: false, isError: false, error: null }),
  useUploadResume: () => ({ mutateAsync: mocks.uploadResume, isPending: false }),
  useRemoveResume: () => ({ mutateAsync: mocks.removeResume, isPending: false }),
  useDownloadResume: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useOpenJobs: () => ({
    isLoading: false,
    data: [{ id: 5, jobCode: 'JOB-2026-0005', title: 'Backend Engineer', companyName: 'Acme' }],
  }),
}))

function renderForm(url = '/candidates/new') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/candidates/new" element={<CandidateFormPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole('textbox', { name: 'Full name' }), 'Priya Sharma')
  await user.type(screen.getByRole('textbox', { name: 'Contact number' }), '+91 98765 43210')
  await user.type(screen.getByRole('textbox', { name: 'Personal email' }), 'priya@mail.test')
  await user.type(screen.getByRole('textbox', { name: 'Current role' }), 'Senior Engineer')
  await user.type(screen.getByRole('textbox', { name: 'Current company' }), 'Globex')
  await user.type(screen.getByRole('spinbutton', { name: 'Current CTC (LPA)' }), '18.5')
  await user.type(screen.getByRole('spinbutton', { name: 'Expected CTC (LPA)' }), '25')
}

describe('CandidateFormPage', () => {
  beforeEach(() => {
    mocks.mutate.mockReset()
    mocks.uploadResume.mockReset()
    mocks.removeResume.mockReset()
  })

  it('validates required fields and the LinkedIn URL', async () => {
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByRole('textbox', { name: 'LinkedIn profile' }), 'https://example.com/me')
    await user.click(screen.getByRole('button', { name: 'Add candidate' }))

    expect(await screen.findByText('Full name is required.')).toBeInTheDocument()
    expect(screen.getByText('Contact number is required.')).toBeInTheDocument()
    expect(screen.getByText('Current CTC is required.')).toBeInTheDocument()
    expect(screen.getByText(/Enter a full LinkedIn URL/)).toBeInTheDocument()
    expect(mocks.mutate).not.toHaveBeenCalled()
  })

  it('reveals variable pay and submits to the preselected job', async () => {
    const user = userEvent.setup()
    renderForm('/candidates/new?jobId=5')

    expect(screen.queryByRole('spinbutton', { name: 'Variable component (LPA)' })).not.toBeInTheDocument()
    await fillRequired(user)
    await user.type(screen.getByLabelText(/^date of birth/i), '1994-05-17')
    await user.click(screen.getByRole('checkbox', { name: /includes variable pay/i }))
    await user.type(screen.getByRole('spinbutton', { name: 'Variable component (LPA)' }), '3')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Notice period' }), '60 days')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Job' })).toHaveValue('5'))
    await user.click(screen.getByRole('button', { name: 'Add candidate' }))

    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(1))
    expect(mocks.mutate.mock.calls[0][0]).toMatchObject({
      fullName: 'Priya Sharma',
      dateOfBirth: '1994-05-17',
      level: 'MidLevel',
      currentCtcLpa: 18.5,
      currentCtcIncludesVariable: true,
      variablePayLpa: 3,
      expectedCtcLpa: 25,
      noticePeriodDays: 60,
      companyEmail: null,
      linkedInUrl: null,
      jobId: 5,
    })
  })

  it('saves without a date of birth, since it is optional', async () => {
    const user = userEvent.setup()
    renderForm()

    await fillRequired(user)
    await user.click(screen.getByRole('button', { name: 'Add candidate' }))

    await waitFor(() => expect(mocks.mutate).toHaveBeenCalledTimes(1))
    expect(mocks.mutate.mock.calls[0][0]).toMatchObject({ fullName: 'Priya Sharma', dateOfBirth: null })
  })

  it('rejects resumes that are too large or not PDF/Word, before uploading', async () => {
    const user = userEvent.setup({ applyAccept: false })
    renderForm()
    const input = screen.getByLabelText('Resume')

    await user.upload(input, new File([new Uint8Array(1024 * 1024 + 1)], 'big.pdf', { type: 'application/pdf' }))
    expect(screen.getByRole('alert')).toHaveTextContent('The resume must be 1 MB or smaller.')

    await user.upload(input, new File(['x'], 'photo.png', { type: 'image/png' }))
    expect(screen.getByRole('alert')).toHaveTextContent('PDF or Word')
    expect(screen.queryByText('photo.png')).not.toBeInTheDocument()
  })

  it('uploads the picked resume after the candidate is saved', async () => {
    const user = userEvent.setup()
    const resume = new File([new Uint8Array(150 * 1024)], 'Priya CV.pdf', { type: 'application/pdf' })
    mocks.mutate.mockImplementation((_request, options) =>
      options.onSuccess({ id: 42, fullName: 'Priya Sharma', resume: null }),
    )
    mocks.uploadResume.mockResolvedValue({})
    renderForm()

    await fillRequired(user)
    await user.upload(screen.getByLabelText('Resume'), resume)
    expect(screen.getByText('Priya CV.pdf')).toBeInTheDocument()
    expect(screen.getByText(/150 KB · uploads when you save/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add candidate' }))

    await waitFor(() => expect(mocks.uploadResume).toHaveBeenCalledWith({ candidateId: 42, file: resume }))
    expect(mocks.removeResume).not.toHaveBeenCalled()
  })
})
