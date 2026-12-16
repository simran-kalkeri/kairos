import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import TaskCard from '../components/TaskCard.jsx';
import TasksView from '../views/TasksView.jsx';

const task = (over) => ({
  id: 't1',
  title: 'Write report',
  description: '',
  category: 'assignment',
  estimateMinutes: 90,
  deadline: null,
  dependsOn: [],
  status: 'Open',
  completedAt: null,
  loggedMinutes: 0,
  timerRunning: false,
  ...over,
});

const noop = () => {};
const handlers = { onStatus: noop, onTimer: noop, onLog: noop, onEdit: noop, onDelete: noop };

function mockFetch(routes) {
  const calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      const method = init.method ?? 'GET';
      const path = url.replace(/^https?:\/\/[^/]+/, '');
      calls.push({ method, path, body: init.body ? JSON.parse(init.body) : undefined });
      const handler = routes[`${method} ${path}`];
      if (!handler) return new Response(JSON.stringify({ error: 'not mocked' }), { status: 500 });
      const [status, body] = handler(calls.at(-1));
      return new Response(JSON.stringify(body), { status });
    }),
  );
  return calls;
}

describe('TaskCard', () => {
  it('offers the actions the status rules allow', () => {
    const { rerender } = render(<TaskCard task={task()} titles={new Map()} blockedBy={[]} {...handlers} />);
    expect(screen.getByRole('button', { name: 'Mark started' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark done' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();

    rerender(<TaskCard task={task({ status: 'Done' })} titles={new Map()} blockedBy={[]} {...handlers} />);
    expect(screen.getByRole('button', { name: 'Reopen' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start timer' })).not.toBeInTheDocument();
  });

  it('blocks starting and finishing while a dependency is unfinished', () => {
    render(
      <TaskCard task={task({ dependsOn: ['n1'] })} titles={new Map([['n1', 'Collect notes']])} blockedBy={['Collect notes']} {...handlers} />,
    );
    expect(screen.getByText('Waiting on Collect notes.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start timer' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mark done' })).toBeDisabled();
  });
});

describe('TasksView', () => {
  it('lists tasks, counts them by status and filters', async () => {
    mockFetch({
      'GET /tasks': () => [200, [task(), task({ id: 't2', title: 'Read paper', status: 'Done', category: 'reading' })]],
    });
    const user = userEvent.setup();
    render(<TasksView version={0} onChange={noop} />);
    expect(await screen.findByRole('heading', { name: 'Write report' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Done 1$/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Done 1$/ }));
    expect(screen.queryByRole('heading', { name: 'Write report' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Read paper' })).toBeInTheDocument();
  });

  it('creates a task with the fields the API expects', async () => {
    const calls = mockFetch({
      'GET /tasks': () => [200, []],
      'POST /tasks': ({ body }) => [201, task(body)],
    });
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<TasksView version={0} onChange={onChange} />);
    const form = await screen.findByRole('form', { name: 'New task' });
    await user.type(within(form).getByLabelText('Task'), 'Lab record');
    await user.type(within(form).getByLabelText('Category'), 'lab');
    await user.type(within(form).getByLabelText('Your estimate (minutes)'), '30');
    await user.click(within(form).getByRole('button', { name: 'Add task' }));
    const post = calls.find((c) => c.method === 'POST');
    expect(post.body).toEqual({ title: 'Lab record', description: '', category: 'lab', estimateMinutes: 30, deadline: null, dependsOn: [] });
    expect(onChange).toHaveBeenCalled();
    expect(within(form).getByLabelText('Task')).toHaveValue('');
  });

  it('shows the API error when an action fails', async () => {
    mockFetch({
      'GET /tasks': () => [200, [task()]],
      'PUT /tasks/t1': () => [409, { error: 'Finish "Collect notes" first' }],
    });
    const user = userEvent.setup();
    render(<TasksView version={0} onChange={noop} />);
    await user.click(await screen.findByRole('button', { name: 'Mark done' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Finish "Collect notes" first');
  });

  it('explains when the backend is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    render(<TasksView version={0} onChange={noop} />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Can't reach the Kairos API");
  });
});
