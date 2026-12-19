import { afterEach, expect, it, vi } from 'vitest';
import { chat } from './chat.mjs';

const content = 'Write a LinkedIn post with a timeline diagram.';
const messages = [{ role: 'user', content }];
const image = { id: 'diagram', kind: 'image', value: 'Two requests on a timeline' };

function reply(block) {
  const action = { message: 'Draft ready.', blocks: [block] };
  const events = [
    { type: 'message_start' },
    { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', name: 'compose_canvas' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(action) } },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
    { type: 'message_stop' },
  ];
  return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''));
}

afterEach(() => vi.unstubAllGlobals());

it('repairs a malformed streamed canvas once without returning rejected content', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(reply({ ...image, value: 'x'.repeat(241) })).mockResolvedValueOnce(reply(image));
  vi.stubGlobal('fetch', fetch);
  const result = await chat('sample', messages, [], undefined, '', null, vi.fn());
  expect(result.patch.blocks).toEqual([image]);
  expect(fetch).toHaveBeenCalledTimes(2);
  const retry = JSON.parse(fetch.mock.calls[1][1].body);
  expect(retry.tool_choice).toMatchObject({ type: 'tool', name: 'compose_canvas' });
  expect(retry.system).not.toContain('x'.repeat(241));
});

it('rejects a second invalid layout and never retries a provider failure', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(reply({ ...image, url: 'image' }))
    .mockResolvedValueOnce(reply({ ...image, src: 'file' })).mockResolvedValueOnce(new Response('', { status: 429 }));
  vi.stubGlobal('fetch', fetch);
  const run = () => chat('sample', messages, [], undefined, '', null, vi.fn());
  await expect(run()).rejects.toMatchObject({ publicMessage: expect.stringMatching(/canvas change/) });
  expect(fetch).toHaveBeenCalledTimes(2);
  await expect(run()).rejects.toMatchObject({ publicMessage: expect.stringMatching(/rate limit/) });
  expect(fetch).toHaveBeenCalledTimes(3);
});
