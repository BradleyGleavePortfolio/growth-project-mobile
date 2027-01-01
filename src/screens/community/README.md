# Client Community

Every page a client opens from Community home has a way back in every state.
A lesson, a challenge, an event and a post use `communityBack`: one page back, or Community
home when nothing is beneath it. A space chat has the space list alone at its top left (CHAT-LOOK-M, the owner's goal
picture): the list's first row, Home, leads out, and Android's Back and the iPhone's swipe go where they went before. `CommunityPage` holds the keyboard view of the last four and of
the leaderboard around the bar and the page; `subtitle` and `trailing` give its bar a second line and a button at the right.
`CommunityStates` holds their wait (three still rows), their "did not load", and the rule that a true "none yet" is read
again when its page is back in front (`useReadAgainWhenEmpty`).
In a space chat, a member's and the coach's, a long
space name takes the size at which its words stay whole (`space-chat/fitSpaceName`); the member line is never larger.
Tests: `COMMUNITYCM.back.test.tsx`, `challengeKeyboard.test.tsx`.

CommunityComposerScreen uses the shared deep bar, outlined white fields on the page, DTO character
limits and one forest Post/Send action in a white foot, with "Post published." right over it
(`communityAnswersInSight.test.tsx`). A read that failed under a field that is open is a quiet line
with Try again under the count, so the words never move; the large "did not load" stands only where
there is nothing to write into. On an iPhone the line being typed stays over the foot while the
keyboard is up (`useFieldInView`); not when the "You are offline" band comes or the keyboard gets
taller, and not after a tap at the end of a long text. Rejected drafts stay.
CommunityClassroomScreen, one lesson and one event stand on white cards. A lesson and an event
carry their whole title on the bar's green, which scrolls and stays green on a bounce; an event's
answer that failed, or a link that did not open, says so right over its buttons and is brought
into view. The event itself stays when the read after it finds no signal or a server in trouble,
and goes when the server refuses it: that read forgets the old event (`lib/refusedRead`), so only a
good answer brings it back. From 160 percent text on its two quiet buttons stand one under the
other. "No lessons yet" is read again when Classroom is back in front. Tests:
`communityPagesStyleC.test.tsx`, `communityAnswersInSight.test.tsx`.
A message, post, challenge note or reply whose send fails after Back is told in an
alert, and its words are back where they were written, with their send-once key
(`hooks/useUnsentWords`, `lib/chatDrafts`; a first message is also in the box of the
chat with that person). They stay on the phone until they are sent, cleared or changed.
A first message or a post that fails on the open page is kept the same way when it is
left; a note or a reply is not. The message list and a challenge's notes are read again
when their page is back in front, and say that there is nothing only after a finished
read. The message list keeps its conversations when a read again fails, its own or that of
`/community/me`, unless the server refuses it; then it stays closed until the server answers again
(`lib/refusedRead`). Tests: `COMMUNITYCM.unsent.test.tsx`.
CommunitySpaceScreen uses a serif space name and unfilled hairline post rows.
Post, coach-message, safety and flag-gated voice-note pathways remain reachable.
CommunityThreadScreen is one list under the green bar: the post is its first part, a white card
that scrolls away with the replies, so the reply box stays in sight under a post of any length
(`postReplyBoxInSight.test.tsx` lays the page out with the phone's own engine). The replies are the
rows of a second card, each reply's three dots on the line of its name (`postFirstSight.test.tsx`:
how many stand whole without a scroll). A reply just sent is brought into view, however many stand
above it and also through a slow read of the list; a drag or a tap on the iPhone's status bar ends
that (`sentReplyInView.test.tsx`). A drag, or a tap on the words, puts the keyboard away. The post
and the replies each distinguish loading and failure, the replies a true empty too, whose action
focuses the reply input.
The post and each reply carry a letter tile, whose letter comes from a sent name alone, and
an author/time line: "You" and "Your coach" come from ids, any
other name only from the server's `author_name` (first name), otherwise only the time.
Reactions show the server's summary (the post's `reactions`, else the state the last tap
returned), flip while a tap is in flight, and a second tap removes the reaction. The
author deletes their own post from its "..." menu after a confirm
(DELETE /community/posts/:postId); replies have no delete endpoint. Pull to refresh
reloads the post and its replies. Tests: `CommunityThreadScreen.test.tsx`.

A Hall or space post, a reply, or a challenge comment that a coach removed (backend
#1176; the reads send `X-Client-Removed-Rows: 1` from `api/communityRemovedRows.ts` and
`api/communityChallengesApi.ts`) keeps its place as the voice notes' one quiet line
(`components/community/removed/VoiceRemovedPlaceholder`, worded by `removedRowLine`):
the author reads "Your coach removed your post" / "Your coach removed your comment" with
the Community safety link, and anyone else "Removed by Coach {name}". The coach who
removed it would read "You removed this post" / "You removed this comment", but coaches
use their own post page (`CoachCommunityPostDetailScreen`), which does not opt in yet, so
no coach sees that line today. The row has no title,
words, reactions, menu or reply box, and a removed Hall row does not open. A removed
post's page keeps the "Post" header and its author/time line. A `community.post.updated`
ping re-reads the post lists, the post page, its replies, Today and open Find searches
that can hold a post. Once one read shows a post as removed, the post page shows none of
its replies, even ones cached from before, and `settleRemovedPost` turns the post's other
cached copies (list rows, post page) into the line and drops it from Today's pinned slot
and Find, even when their own re-read failed. A server without #1176 ignores the header
and nothing changes.
Tests: `CommunitySpaceRemovedPost.test.tsx`, `CommunityThreadScreen.test.tsx`,
`CommunityThreadScreen.removedRows.audit.test.tsx`, `CommunityThreadScreen.settleRemoved.test.tsx`,
`CommunityChallengeDetailScreen.test.tsx`, `hooks/__tests__/usePostRemovalPing.test.tsx`.

ReactionBar offers Like, Fire, Strength, Love, Clap and Celebrate from the single
`COMMUNITY_REACTION_BY_KIND` registry in `api/communityApi.ts`. REST accepts exact
emoji graphemes; named kinds are for realtime only. Raised hands display the
backend celebration key; target and eyes are not offered. The quick row's first
four are Like, Fire, Strength and Love. Accepted stored keys remain tappable;
unknown/legacy stored keys keep their glyph and count as read-only content.
No reaction layout, wording or haptic behaviour changed (REACTFIX, agent 146).
Tests: `components/community/__tests__/ReactionBar.test.tsx`.

Today is a calm date-led column built from `src/ui` (`Screen`, `Headline`,
`Overline`, `QuietSection`, `PrimaryButton`): a TODAY overline over the serif
date, one hairline section per item (overline, serif title, muted meta, chevron)
and one rounded forest action pinned in the footer (New post, or the empty
state's destination). Loading is the shared skeleton and a failed load is the
shared QuietError text retry (REDO-HABITS-CAL-COMM-133). The server supplies cohort name
and count, pinned title, event start and challenge end; no author name, post body,
post timestamp or engagement count is invented. “Pinned post” does not imply its
author is the client's coach.

`CommunityHomeScreen.tsx` (C6-M1S, `featureFlags.communityHomeV2`; off, the tab opens on
the shell below) is the client's Community Home, built to the goal pictures client_1_home,
client_2_activity and client_5_drawer (CLIENT-COMMUNITY-HOME-M, #DYN-E90). A deep masthead
holds the community's gold letter and its name, whole at every text size (one line from 28
down to 22, then more lines, never dots), and Search with `communitySearch`. The name is the
coach's own; while it is still the one from set-up (`named` false on the workspace answer,
or the word "Community" from an older server) it is "{Coach}'s community". A server that sends
`coach` has the whole answer: null there, an address or "Member" is no name, and the title
stays "Community". The name is read again each time the page is back in front.

Under it stands `components/community/CommunityTabs`: Home and Activity always, Challenges
once there is one to show this client (#203-E222). Activity carries its number and is the
coach page's `CoachActivityTab`; with nothing in it, "Nothing new". A tab once seen keeps its
place, and its list is read again when more is new. Activity, the number and the rows, for the
coach's Home too (`hooks/useCommunityActivity.ts`, by `useReadAgain` in `coachHomeList.ts`):
when the unread count of `community/me` moves, up or down, and when the page or the app is
back in front. Activity and Challenges: when the tab is opened again after more than 30
seconds; Challenges then also when the app is back. One read for each cause (one more when it
met a read already on its way), nothing while another page is in front, no timer; only a pull
turns the wheel at the top. A later read that is lost leaves the page and its tabs as
drawn; only a first one, or the server's own no, shows the error page. Android's Back on
Activity or Challenges goes to Home.

Home is `components/community/SpaceTree`: Spaces, the coach's own sections and Direct
messages, then Community safety. A row is 46 high with a drawn icon (`SpaceGlyph`), the name
and at most one thing at the right: the unread number (99+ from 99), "Private" on Leaderboard
while `GET /me/leaderboard` says the client does not share, or "7 of 12" on Challenges when
the challenge list carries the client's own progress. Challenges stands under the space its
challenge belongs to, else under Leaderboard. A public space has a globe, an announcement
space a speaker; a space on Mute all (`notify_mode`) is grey with a crossed bell. What the
server does not send draws nothing. Direct messages holds the coach's row, the former coach's
card and, with `communityDm`, "All messages" (the message list). Sections fold and say what is
new under them. Classroom comes only with both `communityClassroom` and `learnHub`
(LEARN-SOON-M).

A space page's "Open space list" (`SpaceDrawer`) is a deep drawer: Home first (it leads to
this page's Home tab, also from a space a push opened), then the same tree with the open
space on a leaf edge. "Jump to a space or person" filters by name; it slides 250 ms (Reduce
Motion: fade), and a space picked there replaces the open one, so Back returns Home. Loading
is a still skeleton; a failed read shows the error with Try again (error tick if it fails
again). Tests: `ClientCommunityHome.test.tsx`, `CommunityHomeMessagesDoor.test.tsx`,
`CommunityHomeScreen.test.tsx`.

`CommunitySpaceChatScreen.tsx` (SC-M1, `featureFlags.communitySpaceChat`, default off) is
the space chat: one stream per space, newest at the bottom (a short one stands at the top), with the name and the member
count in the header.
CHAT-LOOK-M (the owner's goal pictures client_3_chat and coach_4_chat, 12-27): before the name stands `SpaceSign`
(a loudspeaker for Announcements, a globe for a space open to all, else the hash). A message has no dots: a press and
hold anywhere on it, a voice note's player and a reply's quote too, opens `SpaceMessageSheet` with Reply in thread, Copy text, Report
("Reported" once it is), Block, Delete (one's own) and the coach's Remove for everyone, and
the same ways are actions on the message for a screen reader; `SafetyMenu` still runs each of them. Loading is
`SpaceChatSkeleton`, five still rows. Where a client cannot post stands one sage line, "Only Sam posts here."
CHAT-REACTIONS-M: under a message stand its tags ("Like 3", one's own with a forest edge), and the hold sheet begins with six
tiles (Like, Strong, Clap, Fire, Love, Celebrate), on one's own message and in Announcements too; both are
`SpaceReactions`. A tap shows at once and `useSpaceChat.react` sends it to `/community/messages/:id/reactions`; a refusal
takes it back. While the server sends no `reactions` on a message (before growth-project-backend#1464 is live) there are no
tags and no tiles. A screen reader hears the tags in the message's label and finds "React" among its actions.
CHAT-PIN-M: while the space has a pinned message, one sage line stands under the bar (`PinnedLine`: "Pinned" and the
message's title, or its first words). A tap goes to the message and lights it; the older pages are read first
(`useWayToPinned`, ten pages at most for each tap). A message with a `title` shows it over its text, and a reply quotes it
by its title; when the message is not on the phone, that title comes with the quote (growth-project-backend#1475), and an older
server's quote says the first words. The coach's hold sheet has "Pin to the top" ("Unpin" on the pinned one) on a first message, sent by
`useSpaceChat.setPin` to `/community/cohorts/:id/pin`; a new pin takes the place of the last one. The line goes at once when
its message is removed or its author is blocked. While the server sends no `pinned` (before growth-project-backend#1467 is
live) there is no line and no Pin row.
The coach's info button opens the space's page. A member's opens
`components/community/space-chat/SpaceInfoSheet` (FR-871R7): the name, the member count,
the purpose the coach wrote (the space's `description` on GET /community/cohorts, shown
only when it has text; backend#1178 adds the field, so it is read as optional) and the
people in the space from GET /community/cohorts/:cohortId/members, grouped Coach, Team
and Members with the viewer first as "You". A client's own coach reads "Your coach" beside "Message Sam", while that
chat is open. From 50 people on a search stands over the list, which begins with five and "Show all"; the coach and
the team are then asked for by role. People load 50 at a time (Show more), stay in
memory only, and are asked for only after the server has let this person in on this
visit; a 403 or 404 lists no one. Loading is the shared QuietLoading; a failed read is one
calm line with Try again (the connection line when offline). When the chat's own read
failed (not a refusal), the people line says so with Try again, which reloads the chat
(FR-897). The keyboard goes away before the sheet opens.
Block, on the hold sheet and as a row's action, follows one rule, `canBlockInSpace`
(`components/community/space-chat/spaceBlock.ts`, BLOCK-SPACE-M), the server's own: any
member; the space's coach only for a client whose own coach is known and is someone else.
Tests: `CommunitySpaceChatScreen.test.tsx`, `CHATREACTIONSSpace.test.tsx`, `CHATLOOKSpace.test.tsx`, `CHATLOOKPeople.test.tsx`, `src/__tests__/blockSpaceM.test.tsx`.

The shell retains Today, Hall, Cohorts, Challenges and Messages behind their
existing flags, with underlined text segments and real unread counts. Safety and
coach-gated leaderboard stay visible; Find and Classroom open their existing
routes when enabled. Loading, retry and true-empty states remain distinct.
Empty actions name their actual Hall/community-message/coach-message destination;
coachless accounts see no unavailable coach-message action. New post opens the
existing composer only after an enabled Today response confirms a workspace and
Hall is enabled. Event/challenge feature-off fallbacks are unchanged.

`CommunityChallengesScreen.tsx` is two pages with one read. `embedded`, it is the third
tab (CHALLENGES-TAB-M, `components/community/challenges/ChallengesTab.tsx`): the week of
the challenge's space, one card with the joined challenge that runs and ends first
(number, one piece for each session up to 31, else one bar; days left by the phone's own
day), its Log button and sheet, or Join while none is joined, then All challenges and
Leaderboard. Pushed, it is "All challenges" in Style B (`challenges/ChallengeRow.tsx`): the
deep bar with the space's name when all belong to one space, then "You are in" on deep
cards, "Open to join" with one Join on each, and "Finished"; an empty group is not drawn and
a card opens the challenge detail. An older server is asked for each one's progress, but only
while there are no more than five; one of which nothing is known has its days and no Join.
Waiting, none yet, a failed read and "showing what was saved" are one for both; a refused
read (a closed community) shows nothing that was saved. The challenge reads send
`x-client-challenge-view: 2`; the progress, the names and the space's days (`starts_at`,
`ends_at` on the cohorts) are optional keys, and one that is not there draws nothing.
Tests: `components/community/challenges/__tests__`.
`CommunityChallengeDetailScreen.tsx` is the page of one challenge as the owner's picked
board draws it (CHALLENGE-PAGE-M): the own number on a deep card, one main button (Join,
then Log progress), the coach's words, the board (`ChallengeBoard.tsx`), the notes
(`ChallengeNotes.tsx`), and behind the i the days, the goal and Stop sharing. The screen
keeps the reads, the writes and the states. The board is asked for only while the server
says that the client shares, never stored, and dropped with Stop sharing; the last tap on
sharing always reaches the server. The own place leads the board and a hold on another
row asks to block. Who set the challenge, how many share and the names of the board come from the newer view; an older
server's answer draws none of them ("Member" for a name). On such a server a challenge
for the whole community has no board, since sharing there is refused. The names beside
the notes are those of the space's people (`spaceMembers.ts`).
The first and the last day of a challenge are the coach's on every phone, client's and coach's:
`utils/challengeDays.ts` reads them from the two moments the server keeps (CHALLENGE-DAY-LOG-M).
Whether it runs goes by the moments themselves, as on the server, which takes a log for 24 hours
after the end; so long Log progress stays. A join or a log refused with `community.challenge.ended`
or `.not_started` says one sentence (`challengeClosedWords`), and nothing offers another try.
Tests: `CommunityChallengesScreen.test.tsx`,
`CommunityChallengeDetailScreen.test.tsx`.

Tests: `CommunityTodayScreen.test.tsx`, `communityLeaderboardEntry.test.tsx`,
`communityMessageCoach.test.tsx`. Design rules: `docs/QUIET_LUXURY_DOCTRINE.md`.

## Coach Community Home and New space (D10-BUILD-COMMUNITY)

The coach stack's first page is `CoachSpacesHomeScreen.tsx`, whatever `communityHomeV2` and
`communitySpaceChat` say (COACH-OLD-PAGES-M; the page of before the spaces and its list of cohorts are gone), built to the goal pictures coach_1_home, coach_2_first_day,
coach_3_activity and coach_8_menu (COACH-COMMUNITY-HOME-M, #DYN-E88, #ALM-E202). A deep
masthead holds the community's letter, its name and a small chevron, one button; Search; and
the two halves, Home and Activity, with Challenges as a third while there is one (`HomeActivitySwitch`). The name is whole at every text size
(one line from 28 down to 22, then more lines, never dots); while nobody has chosen one
(`named` false on the workspace answer, or the word "Community" from an older server) it is
"{Coach}'s community".

Home is one plain list, on the coach's first day too. A row is 46 high: a drawn icon
(`SpaceGlyph`, `CoachGlyph`), a name, and the unread number (99+ from 99) with the name bold.
Client messages; Reports, only while one waits or their number could not be read; Spaces, with
the plus that opens New space; then the coach's own sections (`coachSpaceTree.ts`), each
folding, "{n} new" while folded, 18 pt further in per level. The page stays mounted, so
`useReadAgain` (`coachHomeList.ts`) reads the list and Inbox again when the community's own
unread count moves, and those and the reports when the page or the app is back in front: once for
each, nothing while another page is in front. The platform owner sees several communities:
`homeTree` keeps one community's rows together. A public space has a globe, an
announcement space a speaker. The parts are `components/community/coach/CoachSpaceRow.tsx`.

A tap on the name slides up what is not a space (`CoachHomeSheets.tsx`): Community name (below),
Inbox (the rows of its first page, less the people the coach blocks; a KT-2 REGISTRY row), Direct
messages, Events, Reports (always, Apple 1.2) and Edit layout, each only while the stack has its page. A
press and hold on a space, or its screen reader actions, offers Space settings, Who has access
and, on a public one, its invite. What a sheet opens waits until the sheet has gone.

Activity is `CoachActivityTab.tsx` (the client's Activity draws it too): new rows bold with a
leaf dot, "Nothing new" while it is empty; only a pull turns its wheel. A reply opens its thread once the stack has
`CommunitySpaceThread`, until then the space at that message.

While the Messages tab opens this page (`chatOpensSpaces()` in `navigation/coachInbox.ts`), its first row is "Client
messages" (CLIENT-MESSAGES-ROW-M, owner #203-E227), bold with the tab badge's own number, handed on by `CoachNavigator`
(`CoachUnread`) and read again when the page comes to the front and on its pull (`readUnreadAgain`). It opens the list of
client chats (`openClientMessages`: Messages > `MessagesInbox`, whatever was left open over it), and Back leads here. A
coaching chat is never merged with a Community direct message. Test: `navigation/__tests__/chatCommunityM.test.tsx`, t11
and t12.

New space opens `CoachNewSpaceScreen.tsx` (v1 to v3: name and kind, then All my clients or
Included with a package, then the packages). The create goes through `useCreateCohort` with
exactly the keys the coach chose. On v2 and v3 the top bar's Back, Android's Back and the
iPhone edge swipe step back one step with the entries kept (`usePreventRemove`, which
native-stack can hold against the swipe); Close on v1 and a Create leave once.

A notice that still names the old list, `CoachCommunityCohorts`, opens the Home (`services/pushTapRouter.ts`). Tests: `D10CCoachHome.test.tsx`,
`components/community/coach/__tests__/coachHomeSheets.test.tsx`, `CoachActivity.test.tsx`, `D10CNewSpace.test.tsx`,
`navigation/__tests__/D10CCoachHomeSwitch.test.tsx`, `api/__tests__/D10CCreateBody.test.ts`.

## The coach names the community (COACH-COMMUNITY-NAME-M)

The first row behind the name on the coach's Home, "Community name" with the name of today at its right, opens
`components/community/coach/CommunityNameSheet.tsx`: one field and Save. The row is there only for the community's own
coach, and only while the server says whether a name was chosen (`named`); an older server cannot save one. The field starts
with the chosen name or, before that, with the server's `suggested_name` (the business name of the sign-up). 2 to 60
characters, counted as a person counts them. `useRenameCommunity` sends PATCH /community/workspaces/:id `{ name }` and puts
the answer into the one key the coach's Home and the client's Home read (`useCommunityWorkspace`), then reads it again, after a failed
Save too, since the server may have the name and only its answer got lost. The field cannot be changed while a Save runs. A
refused name stays in the field with the reason under it; a flagged one shows the 911 and 988 line as every community text
does. The tile takes `tileLetter(name)` (`components/community/tileLetter.ts`): the first letter or digit, or a whole flag or
picture when the name has none. Tests: `components/community/coach/__tests__/communityNameSheet.test.tsx`,
`components/community/__tests__/tileLetter.test.ts`.

## What the coach's list knows of each space (COACH-SPACE-DATA-M)

`useCoachCohorts()` gives each row the server's `unread_count` (the coach's new messages in it, 0 to 99, where 99 is 99 or
more; 0 from a server that sends none), the section it sits in (`parent_id`, null at the top level), its place there
(`sort_order`) and its packages (`package_ids`). One odd field never fails the list. A read in the space reads the list
again, so the number falls. `coachSpaceTree.ts` puts the rows in the order and the layers the coach made (at most 3; a row
whose section is missing, is no section or loops back sits at the top level, so no space is ever lost), and gives the folded
view and the sections a new space can go in. `coachCommunityApi.saveLayout` saves places in one call. The Home draws the
numbers and the layers. Tests: `coachSpaceTree.test.ts`, `api/coachCommunityApi.test.ts`, `hooks/__tests__/coachSpaceData.test.tsx`.

## Space settings and Posting (COACH-SPACE-SETTINGS-M)

`CoachSpaceSettingsScreen.tsx` (the owner's picture coach_7_settings over C6CHAT-S-V2
k03; the info button in a coach's space opens it) has the space's name and
description and one row each for Visibility, Who can post and Members, and Invite
link for a public space. No "Default space" tag and no Notifications row (the bell in
the space does that). `CoachSpacePostingScreen.tsx` (k05) is behind Who can post. Both
save only what changed, once per tap. The bar, the button and the drawn signs of these
pages are in `components/community/coach/SpaceFormParts.tsx`; the bottom bar steps
aside on all three (`CoachNavigator`). Tests: `CSSMSpaceSettings.test.tsx`.

## Edit layout, the coach's order and sections (COACH-EDIT-LAYOUT-M)

`CoachEditLayoutScreen.tsx` (C6CHAT-S-V2 l1, route `CoachCommunityEditLayout`; the menu behind the
community's name opens it) draws the coach's tree with who sees each space (`CoachSpaceTag.tsx`: the tags stand on this page
only). The top level is its spaces first and its sections after them, each moved among its own kind, because the Home and the
client's list (`components/community/spaceLayers.ts`) draw it so; `coachLayout.test.ts` U11 holds the two together. The three
dots of a row give Move to, Move up and Move down; Move to opens `CoachMoveSheet.tsx` (l3), so everything works without a
drag, and each move is told to a screen reader with the space's new place. Moves change a draft on the phone
(`coachLayout.ts`). Done sends one PATCH /community/workspaces/:id/layout with only the rows that changed, then every page
that reads `useCoachCohorts()` has the new order. On an iPhone Cancel, at the left of the bar, is the way of Back. Leaving with moves that are not saved asks first; while Done saves, Back
waits. When the server refuses a layout because a space or its section is gone, the page shows the latest one and says so. At
most 3 levels, and a section never goes inside itself. New section and New space open New space with each section's level in
the draft; a public space made there comes back to this page while moves are not saved (its invite waits on the Home).

A row held by its six dots goes with the finger (l2, COACH-LAYOUT-DRAG-M). `coachLayoutDrag.ts` has the sums (where a row may
land: the places Move to offers, spaces first at the top level) and the hold (200 ms, the list scrolls along near its edges).
The leaf line stands only at a place that takes the row. A space laid on the name of a folded or empty section goes inside it,
from above and from below. A finger gone 40 points left steps out one level; gone 16 points right, a section goes inside the
section above it (from the dots to the edge of the screen there are only 26). Let go over the title or the foot, all is as it
was. A new order, space, section, name or tag ends the hold, new numbers do not. While a row is held, whatever else would change
the list rests on one value of the page, `busy`, as while Done saves. To leave the drag out of a build: that file, its two tests, and what the page takes from it.
For a screen reader the dots open the Move sheet and move the row up and down. Tests: `CELDrag.test.tsx`,
`coachLayoutDrag.test.ts`, `CELLayout.test.tsx`, the seats' `CELLayout.btestLO1`, `btestLO1318` and `btestLS1`, `coachLayout.test.ts`,
`CoachSpaceTag.test.tsx`.

## Who has access and Change visibility (COACH-SPACE-ACCESS-M)

`CoachSpaceAccessScreen.tsx` (C6CHAT-S-V2 k04, route `CoachSpaceAccess { cohortId,
cohortName? }`; Space settings' Visibility and
Members rows both open it, so there is one list) shows a space's current choice
(Included with a package and its packages, All my clients, or Public on TGP) on
k04's sage card, Change visibility, and every member but the coach, by name, with why
they are in (a package member: "{package} · until {date}" from the roster's access).
Remove sits in each removable row's menu and goes through the confirm; a person whom
the space's rule lets in without a row of their own has no menu.
Last stands Add a client, except in a public space: `AddClientSheet.tsx` lists the
coach's own clients who are not in, and a tap sends their `user_id` (`useAddClient`;
nobody is sent anything). It is also the way back for someone who was removed. The
page then reads the list again before it says who is in, because a package space
still asks for its package and a person who left comes back only by their own Join; in
a package space it reads who left (`spaceLeaveMuteApi.listLeft`) before it names one of
the two. That line is the end of the page, and the page goes to it. The question before a removal says of a public space that its link still works.
A person the coach blocked keeps their row, with Remove, and it says "Blocked" (#ALM-E243).
Change visibility opens `CoachNewSpaceScreen.tsx` with `edit`: v2 and v3 for that space
with its current choice, "Save changes" sends PATCH /community/cohorts/:id with
exactly `{ visibility: 'clients' }` or `{ visibility: 'package', package_ids }`
(`useUpdateCohortAccess`). New space also says "You can change this later." on v2
and gives v3's total line from `usePackageReach` (COMMUNITY-PACKAGE-REACH-BE).
Public is COACH-PUBLIC-SPACE-M's. Tests: `CSAMAccess.test.tsx`,
`CSAMChangeVisibility.test.tsx`.

## New space: sections, Inside and round choices (COACH-NEW-SPACE-M)

Step 1 of `CoachNewSpaceScreen.tsx` has three kinds, Section the third ("A space that holds spaces. It has no chat of its
own."), and Inside: `CoachInsideSheet.tsx` lists Top level and the sections a space can sit in (at most 3 levels, never one
still on its way to the server), and the create sends `parent_id` only when a section is picked. Section is not offered where
it could hold nothing. Edit layout can open the page with `kind: 'section'` and with `levels`, each section's level in its
draft. Step 2 is three round choices: All my clients creates from there, Included with a package and Public on TGP go on with
Next; a section cannot be public, because nobody could join it from a link. Inside a package section Next opens the packages
with that section's own picked; they stay in that section, from the first frame in which the list no longer has it. A picked
card is sage with a 2 px forest edge. Change visibility (`edit`) has none of the new parts and keeps its package button.
Every step opens at its top, and the button at the foot does nothing until 400 ms after the step is drawn: it stands where the
last step's button was, and the second tap of a double tap must not make a space. "You can change this later." is not said while
Public is picked or for a Section, because the app has no page that changes either.
Tests: `CSLLayers.test.tsx`, `D10CNewSpace.test.tsx`, `CSAMChangeVisibility.test.tsx`, `CoachPublicSpace.test.tsx`.

## Start and change a challenge (COACH-CHALLENGE-START-M, part 1)

`CoachChallengeEditScreen.tsx` ("coach starts challenge - style B", pages B2, B3 and B7; route `CoachChallengeEdit { challengeId? }`,
registered with the S v2 Home while `communityChallenges` is on) starts a challenge, and with an id changes that one. Its doors
are in the next part. Its parts and the arithmetic of goal, days
and name are in `components/community/coach/ChallengeFormParts.tsx`. Five ready tiles fill in goal and unit; the name writes
itself until the coach types one, and the ready sentence stands only while it is 12 sessions. A challenge runs from 0:00 of
its first day to 0:00 after its last, of the coach's phone. The month is this one while 14 days of it are left, else the next.
It opens on the space Everyone (the default space where all can post); a public space has no board, so no Leaderboard row.
Start sends once (`lib/sendOnce`), then the challenge's own page stands in the form's place. The server keeps no key for a
start, so Try again after a lost answer looks in the list first and opens the challenge that stands. Change reads the challenge anew first,
keeps what that read said as its start, and sends only what is different. The unit can change only while the server says that
nobody has joined (`joined_count` 0): a server that does not say it leaves the unit as it is. Once it has begun, only the last
day moves. Wire: `coachChallengesApi.ts`, `useCoachChallenges.ts`. Tests: `CCSChallengeForm.test.tsx`.

## The coach's challenges: the door, the tab, one challenge, its end (CHALLENGE-DOOR)

Pages B1, B5, B6 and B8 of the same style. The door is "Start a challenge" in the sheet behind the community's name, after
Events. It stands only where a challenge can be started (`useChallengesPlace`): `communityChallenges` on, a space that is no
section, and a server with `POST /challenges/:id/end` and the counts. No answer names that server, so the spaces'
`notify_mode`, which came with the same release, stands for it; before it nothing is asked and nothing shows. No read says that the server's own switch for challenges is off
either: the first start it refuses for that (503 `community.disabled`) shuts the door until the app is opened anew.
`CoachChallengesTab.tsx` is the Home's third tab while the community has a challenge: the newest large, the others small, the
finished ones in rows, a plus. `CoachChallengeScreen.tsx` (route `CoachChallenge { challengeId }`) is one of them: joined and
reached the goal, Change, End, the board of those who agreed to be shown (without the people the coach blocks), Open the
chat. End asks first and everyone keeps their result; "Started by mistake? Remove it" asks once more and takes it away for
everyone. One that has not begun can only be removed, a finished one has no buttons. A count the server did not send is left
out, never a nought. Tests: `CHDChallengeDoor.test.tsx`.

## Public on TGP, the coach's half (COACH-PUBLIC-SPACE-M)

New space's step 2 has a third card, Public on TGP (C6CHAT-S-V2 v2). It opens
"Before {space} goes public" (v4, `NewSpacePublic.tsx`): what a person who is not
yet a member sees, then Create public space, which sends `{ name, kind, visibility:
'public' }` and goes back to the Home with the invite sheet open for the new space.
The sheet (`components/community/coach/PublicInviteSheet.tsx`, p1) shows the
space's one link (the public site's `/s/<token>`, from `coachInviteLinksApi`),
how many people joined from it, Copy link, Share link and Reset link (the old link
stops working). Invite link in a public space's settings opens the same sheet, and so
does a press and hold on its row of the Home, which is a screen reader action there
too. The token is read on each open and never written to disk. Tests: `CoachPublicSpace.test.tsx`,
`api/__tests__/CoachInviteLinksApi.test.ts`.

Community reports (`CoachCommunityModerationScreen`, C6CHAT-S-V2 k06): a white page under its own white bar, with Apple's
promise "Each report is reviewed within 24 hours." on it with reports and with none. Oldest first. A report stands closed:
the reason, the space and how long there is, its words held back. "Open report" shows who wrote it, how long ago it was
reported (the server does not say when it was written), the words, the photo or the voice note, and only then the four
decisions (Hide, Warn, Ban, Dismiss), each with its question first. One report is open at a time, so a closed one has no
player. An opened report is brought back under the bar when the one over it closes, and a second quick tap presses nothing
(`StyleCSecondTap`). A photo or a voice note whose link is older than ten minutes gets a new one first: the queue is read
again, once; if that fails the report stays open with the words that say to pull down. Tests: `coachReportsPage.test.tsx`,
`coachReportsOpened.test.tsx` (laid out by the phone's own engine), `coachModerationPhoto.test.tsx`,
`coachModerationVoice.oneAtATime.test.tsx`, `coachWindowsClose.test.tsx`.
