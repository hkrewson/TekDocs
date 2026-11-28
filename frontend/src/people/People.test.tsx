import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, vi } from 'vitest'
import { People } from './People'
import type { PeopleClient, PersonRecord } from './api'
import type { WorkspaceContext } from '../workspaces/api'
import type { SitesClient } from '../sites/api'

const workspace: WorkspaceContext = {
  kind: 'organization',
  id: '00000000-0000-4000-8000-000000000010',
  name: 'Acme Dental',
  classifications: ['client'],
  capabilities: ['overview', 'people'],
  organization: {
    id: '00000000-0000-4000-8000-000000000010',
    name: 'Acme Dental',
    legal_name: '',
    website: '',
    billing_contact_name: '', billing_email: '', billing_phone: '', billing_address_line_1: '', billing_address_line_2: '', billing_city: '', billing_region: '', billing_postal_code: '', billing_country_code: '',
    access_mode: 'assigned_only',
    classifications: ['client'],
    created_at: '2026-08-08T12:00:00Z',
    updated_at: '2026-08-08T12:00:00Z',
  },
}
const person: PersonRecord = {
  id: '00000000-0000-4000-8000-000000000020',
  association_id: '00000000-0000-4000-8000-000000000021',
  organization_id: workspace.id,
  full_name: 'Jordan Avery',
  preferred_name: 'Jordy',
  kind: 'employee',
  role: 'Systems Administrator',
  responsibility: 'Network operations',
  location: 'North Office',
  office: 'Desk 214',
  site_id: null,
  structured_location_id: null,
  phone: '+1 555 010 0240',
  email: 'jordan@example.com',
  created_at: '2026-08-08T12:00:00Z',
  updated_at: '2026-08-08T12:00:00Z',
}
const sitesClient = { list: vi.fn().mockImplementation(() => new Promise(() => undefined)) } as unknown as SitesClient

function peopleClient(overrides: Partial<PeopleClient> = {}): PeopleClient {
  return {
    list: vi.fn().mockResolvedValue({ results: [person], page: 1, page_size: 25, count: 1, has_more: false }),
    retrieve: vi.fn().mockResolvedValue(person),
    create: vi.fn().mockResolvedValue(person),
    update: vi.fn().mockResolvedValue(person),
    archive: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

describe('People', () => {
  beforeEach(() => window.localStorage.clear())

  async function settleDebounce() {
    await act(async () => { await new Promise((resolve) => window.setTimeout(resolve, 250)) })
  }

  it('shows the scoped directory and customizes visible columns', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><People workspace={workspace} client={peopleClient()} sitesClient={sitesClient} /></MemoryRouter>)

    expect(await screen.findByRole('cell', { name: 'Jordan Avery' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'People' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Location' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Responsibility' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Choose visible columns' }))
    await user.click(screen.getByRole('checkbox', { name: 'Location' }))
    await user.click(screen.getByRole('checkbox', { name: 'Responsibility' }))
    expect(screen.getByRole('columnheader', { name: 'Location' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Desk 214' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Responsibility' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Network operations' })).toBeInTheDocument()
    expect(window.localStorage.getItem('tekdocs.people.visible-columns.v1')).toContain('office')
    expect(window.localStorage.getItem('tekdocs.people.visible-columns.v1')).toContain('responsibility')
  })

  it('opens the complete person record from the name and edits within the drawer', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><People workspace={workspace} client={peopleClient()} sitesClient={sitesClient} /></MemoryRouter>)

    await user.click(await screen.findByRole('button', { name: 'Jordan Avery' }))
    const drawer = screen.getByRole('dialog', { name: 'Jordan Avery' })
    expect(within(drawer).getByText('Network operations')).toBeInTheDocument()
    expect(within(drawer).getByRole('link', { name: 'jordan@example.com' })).toHaveAttribute('href', 'mailto:jordan@example.com')

    await user.click(within(drawer).getByRole('button', { name: 'Edit details' }))
    expect(within(drawer).getByLabelText(/Preferred name/)).toHaveValue('Jordy')
    expect(screen.queryByRole('dialog', { name: 'Edit Jordan Avery' })).not.toBeInTheDocument()
  })

  it('loads an off-page record from its URL and protects unfinished edits', async () => {
    const user = userEvent.setup()
    const retrieve = vi.fn().mockResolvedValue(person)
    const client = peopleClient({
      list: vi.fn().mockResolvedValue({ results: [], page: 1, page_size: 25, count: 1, has_more: false }),
      retrieve,
    })
    render(<MemoryRouter initialEntries={[`/people?person=${person.id}`]}><People workspace={workspace} client={client} sitesClient={sitesClient} /></MemoryRouter>)

    const drawer = await screen.findByRole('dialog', { name: 'Jordan Avery' })
    expect(retrieve).toHaveBeenCalledWith({ organizationId: workspace.id }, person.id, expect.any(AbortSignal))
    await user.click(within(drawer).getByRole('button', { name: 'Edit details' }))
    await user.type(within(drawer).getByLabelText(/Preferred name/), ' changed')

    fireEvent(drawer, new Event('cancel', { cancelable: true }))
    const confirmation = within(drawer).getByRole('alertdialog', { name: 'Unsaved changes' })
    expect(within(drawer).getByLabelText(/Preferred name/)).toHaveValue('Jordy changed')
    await user.click(within(confirmation).getByRole('button', { name: 'Keep editing' }))
    expect(within(drawer).queryByRole('alertdialog')).not.toBeInTheDocument()
    fireEvent(drawer, new Event('cancel', { cancelable: true }))
    await user.click(within(drawer).getByRole('button', { name: 'Discard changes' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('withholds prior-workspace people while the next workspace is loading', async () => {
    const list = vi.fn()
      .mockResolvedValueOnce({ results: [person], page: 1, page_size: 25, count: 1, has_more: false })
      .mockImplementationOnce(() => new Promise(() => undefined))
    const client = peopleClient({ list })
    const { rerender } = render(<MemoryRouter><People workspace={workspace} client={client} sitesClient={sitesClient} /></MemoryRouter>)
    expect(await screen.findByRole('cell', { name: /^Jordan Avery$/ })).toBeInTheDocument()

    rerender(<MemoryRouter><People workspace={{ ...workspace, id: '00000000-0000-4000-8000-000000000030', name: 'Second Client' }} client={client} sitesClient={sitesClient} /></MemoryRouter>)

    expect(screen.queryByRole('cell', { name: /^Jordan Avery$/ })).not.toBeInTheDocument()
    expect(screen.getByText('Loading people…')).toBeInTheDocument()
  })

  it('searches all fields, filters one field, and changes sorting', async () => {
    const user = userEvent.setup()
    const list = vi.fn().mockResolvedValue({ results: [person], page: 1, page_size: 25, count: 1, has_more: false })
    render(<MemoryRouter><People workspace={workspace} client={peopleClient({ list })} sitesClient={sitesClient} /></MemoryRouter>)
    await screen.findByRole('cell', { name: 'Jordan Avery' })

    await user.type(screen.getByRole('searchbox', { name: 'Search all person fields' }), 'north')
    await settleDebounce()
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.click(screen.getByText('Person field'))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter field' }), 'role')
    await user.type(screen.getByRole('textbox', { name: 'Filter value' }), 'admin')
    await settleDebounce()
    await user.click(screen.getByRole('button', { name: 'Full name' }))
    await settleDebounce()

    await vi.waitFor(() => expect(list).toHaveBeenLastCalledWith(
      { organizationId: workspace.id },
      expect.objectContaining({ q: 'north', filter_field: 'role', filter_value: 'admin', ordering: '-full_name' }),
      expect.any(AbortSignal),
    ))
  })

  it('creates, edits, and archives a person in the selected scope', async () => {
    const user = userEvent.setup()
    const create = vi.fn().mockResolvedValue(person)
    const update = vi.fn().mockResolvedValue({ ...person, preferred_name: 'Jordan' })
    const archive = vi.fn().mockResolvedValue(undefined)
    render(<MemoryRouter><People workspace={workspace} client={peopleClient({ create, update, archive })} sitesClient={sitesClient} /></MemoryRouter>)
    await screen.findByRole('cell', { name: 'Jordan Avery' })

    await user.click(screen.getByRole('button', { name: 'New person' }))
    await user.type(screen.getByLabelText('Full name'), 'Morgan Ellis')
    await user.selectOptions(screen.getByLabelText('Relationship'), 'contact')
    await user.type(screen.getByLabelText(/Role/), 'Office Manager')
    await user.type(screen.getByLabelText(/Site name/), 'Main Office')
    await user.type(screen.getByLabelText(/Location name/), 'Room 4')
    await user.type(screen.getByLabelText(/Email/), 'morgan@example.com')
    await user.click(screen.getByRole('button', { name: 'Save person' }))
    expect(create).toHaveBeenCalledWith({ organizationId: workspace.id }, expect.objectContaining({ full_name: 'Morgan Ellis', role: 'Office Manager' }))
    expect(await screen.findByRole('status', { name: '' })).toHaveTextContent('Morgan Ellis was added.')

    await user.click(screen.getByRole('button', { name: 'Jordan Avery' }))
    await user.click(screen.getByRole('button', { name: 'Edit details' }))
    const preferredName = screen.getByLabelText(/Preferred name/)
    await user.clear(preferredName)
    await user.type(preferredName, 'Jordan')
    await user.click(screen.getByRole('button', { name: 'Save person' }))
    expect(update).toHaveBeenCalledWith({ organizationId: workspace.id }, person.id, expect.objectContaining({ preferred_name: 'Jordan' }))

    await user.click(screen.getByText('More', { exact: true }))
    await user.click(screen.getByRole('button', { name: 'Archive person' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Archive Jordan Avery?' })
    expect(within(dialog).getByText(/may still appear in other workspaces/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Archive person' }))
    expect(archive).toHaveBeenCalledWith({ organizationId: workspace.id }, person.id)
  })

  it('restores search, field filter, sorting, and page from the URL', async () => {
    const list = vi.fn().mockResolvedValue({ results: [person], page: 3, page_size: 25, count: 60, has_more: false })
    render(<MemoryRouter initialEntries={['/people?q=north&person_field=role&person_value=admin&person_order=-email&person_page=3']}><People workspace={workspace} client={peopleClient({ list })} sitesClient={sitesClient} /></MemoryRouter>)

    await vi.waitFor(() => expect(list).toHaveBeenCalledWith(
      { organizationId: workspace.id },
      expect.objectContaining({ q: 'north', filter_field: 'role', filter_value: 'admin', ordering: '-email', page: 3 }),
      expect.any(AbortSignal),
    ))
    expect(screen.getByRole('searchbox', { name: 'Search all person fields' })).toHaveValue('north')
  })

  it('uses structured site and location choices while retaining display labels', async () => {
    const user = userEvent.setup()
    const create = vi.fn().mockResolvedValue(person)
    const structuredSitesClient = {
      list: vi.fn().mockResolvedValue({
        count: 1,
        results: [{
          id: '00000000-0000-4000-8000-000000000040', organization_id: workspace.id, name: 'Main Campus', code: 'MAIN', address_line_1: '', address_line_2: '', city: '', region: '', postal_code: '', country_code: '', timezone: '', phone: '', created_at: person.created_at, updated_at: person.updated_at,
          locations: [{ id: '00000000-0000-4000-8000-000000000041', site_id: '00000000-0000-4000-8000-000000000040', parent_id: null, name: 'Desk 214', kind: 'desk', code: '', created_at: person.created_at, updated_at: person.updated_at }],
        }],
      }),
    } as unknown as SitesClient
    render(<MemoryRouter><People workspace={workspace} client={peopleClient({ create })} sitesClient={structuredSitesClient} /></MemoryRouter>)
    await screen.findByRole('cell', { name: 'Jordan Avery' })

    await user.click(screen.getByRole('button', { name: 'New person' }))
    await user.type(screen.getByLabelText('Full name'), 'Placed Person')
    await screen.findByRole('option', { name: 'Main Campus' })
    await user.selectOptions(screen.getByLabelText(/Saved site/), '00000000-0000-4000-8000-000000000040')
    await user.selectOptions(screen.getByLabelText(/Saved location/), '00000000-0000-4000-8000-000000000041')
    expect(screen.getByLabelText(/Site name/)).toHaveValue('Main Campus')
    expect(screen.getByLabelText(/Location name/)).toHaveValue('Desk 214')
    await user.click(screen.getByRole('button', { name: 'Save person' }))

    expect(create).toHaveBeenCalledWith({ organizationId: workspace.id }, expect.objectContaining({
      site_id: '00000000-0000-4000-8000-000000000040',
      structured_location_id: '00000000-0000-4000-8000-000000000041',
      location: 'Main Campus',
      office: 'Desk 214',
    }))
  })

  it('keeps the form open when the server denies a change', async () => {
    const user = userEvent.setup()
    const create = vi.fn().mockRejectedValue(new Error('Your account is not authorized to manage people in this workspace.'))
    render(<MemoryRouter><People workspace={null} client={peopleClient({ list: vi.fn().mockResolvedValue({ results: [], page: 1, page_size: 25, count: 0, has_more: false }), create })} sitesClient={sitesClient} /></MemoryRouter>)
    await screen.findByText('No people have been added to this workspace.')

    await user.click(screen.getByRole('button', { name: 'New person' }))
    await user.type(screen.getByLabelText('Full name'), 'Denied Person')
    await user.click(screen.getByRole('button', { name: 'Save person' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('not authorized')
    expect(screen.getByLabelText('Full name')).toHaveValue('Denied Person')
  })

  it('allows location text when saved sites cannot be loaded', async () => {
    const user = userEvent.setup()
    const unavailableSites = { ...sitesClient, list: vi.fn().mockRejectedValue(new Error('Unavailable')) }
    render(<MemoryRouter><People workspace={workspace} client={peopleClient()} sitesClient={unavailableSites} /></MemoryRouter>)
    await screen.findByRole('cell', { name: 'Jordan Avery' })

    await user.click(screen.getByRole('button', { name: 'New person' }))
    expect(await screen.findByText(/Saved sites could not be loaded/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Site name/)).toBeEnabled()
    expect(screen.getByLabelText(/Location name/)).toBeEnabled()
  })
})
