import { Liveblocks } from "@liveblocks/node";

// No-login test mode: the editor is multiplayer and needs a Liveblocks session,
// so we hand it a fixed staging identity (QA Tester) instead of a real login.
// Swap this for real auth when login is added.
const TEST_USER = {
  id: "0a60e74f-5663-4203-b182-d5ed510606c0",
  name: "QA Tester",
};

let _liveblocks: Liveblocks | null = null;
function getLiveblocks() {
  if (!_liveblocks) {
    _liveblocks = new Liveblocks({
      secret: process.env.LIVEBLOCKS_SECRET_KEY!,
    });
  }
  return _liveblocks;
}

export async function POST() {
  const liveblocks = getLiveblocks();
  const session = liveblocks.prepareSession(TEST_USER.id, {
    userInfo: {
      name: TEST_USER.name,
      avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(TEST_USER.name)}&background=random&size=32`,
    },
  });
  session.allow(`workspace-*`, session.FULL_ACCESS);
  const { status, body } = await session.authorize();
  return new Response(body, { status });
}
