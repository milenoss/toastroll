// UK wedding speech guides. UK spelling. Templates are ours, written as fill-in
// outlines; no sample speeches attributed to anyone and no quotes from real people.
import type { QA } from './pages';
export type Speech = {
  path: string; title: string; h1: string; description: string; short: string;
  lead: string; intro: string[];
  structure: [part: string, mins: string, what: string][];
  template: string[];
  thank: [who: string, why: string][];
  sections: [h2: string, paras: string[]][];
  mistakes: string[];
  faq: QA;
};

export const SPEECHES: Speech[] = [
  {
    path: '/guides/father-of-the-bride-speech', short: 'Father of the bride',
    title: 'Father of the Bride Speech: Template & Tips · Toast Roll',
    h1: 'Father of the bride speech: template and tips',
    description: 'How to write a father of the bride speech: a simple structure, a fill-in template, who to thank, how long to speak and the mistakes to avoid on the day.',
    lead: 'The father of the bride traditionally speaks first, so his speech sets the tone for the rest. It has three jobs: welcome everyone, say something true and warm about his daughter, and welcome her new partner into the family. Here’s a structure that does all three in about six minutes, a fill-in template, and what to leave out.',
    intro: [
      'At a traditional British wedding the speeches come after the wedding breakfast, or sometimes before it so the speakers can enjoy their meal. The father of the bride goes first, then the groom, then the best man. Many weddings now change that order or add speakers, and plenty of brides are walked down the aisle by a mum, both parents, a brother or a friend. If that’s you, everything here still applies: just change the names.',
      'Because you go first, you’re also the host. You thank people for coming, you set a relaxed mood, and you hand over smoothly. You don’t need to be the funniest speaker of the day. Warm, sincere and short beats a stand-up routine every time.',
    ],
    structure: [
      ['Welcome', '30 seconds', 'Introduce yourself, welcome everyone on behalf of the hosts, and welcome the other family by name.'],
      ['Thanks', '1 minute', 'Thank guests for coming, especially anyone who travelled far, and anyone who helped with the day.'],
      ['Your daughter', '2 to 3 minutes', 'Two or three short stories that show who she is. Pick moments that make the room smile, not cringe.'],
      ['Her partner', '1 minute', 'When you first met them, what you’ve come to like about them, and a welcome to the family.'],
      ['The two of them', '30 seconds', 'What you see when they’re together, and one wish or piece of advice.'],
      ['The toast', '15 seconds', 'Ask everyone to stand and raise a glass to the couple, using their names.'],
    ],
    template: [
      'Good afternoon, everyone. For those who don’t know me, I’m [your name], [bride’s name]’s dad.',
      'On behalf of [your partner’s name] and myself, welcome. It’s wonderful to see so many of you here, and a special welcome to [partner’s parents’ names] and the whole [surname] family.',
      'Thank you to everyone who has travelled, some of you from as far as [place]. And thank you to [helpers], who [what they did] and made today possible.',
      '[Bride’s name] has always been [one quality]. When she was [age], she [short story that shows it].',
      'That hasn’t changed. Just last year she [recent story showing the same quality].',
      'The first time we met [partner’s name], [what happened, kindly told]. What I’ve come to love about [him/her/them] is [quality], and the way [he/she/they] [something specific they do for your daughter].',
      '[Partner’s name], welcome to the family. You’re stuck with us now.',
      'Seeing the two of you together, [what you notice]. My one piece of advice: [short advice].',
      'So, would you all please stand and raise your glasses to [bride’s name] and [partner’s name]. To [names]!',
    ],
    thank: [
      ['Guests', 'For coming, especially those who travelled or rearranged things to be there.'],
      ['The other family', 'By name. It’s their day too, and a public welcome means a lot.'],
      ['Whoever paid or helped', 'If others contributed to the cost or the work, thank them, without mentioning money.'],
      ['Anyone missed', 'A short, gentle mention of someone who has died can be lovely. Keep it to a sentence or two and move on.'],
    ],
    sections: [
      ['If you get emotional', [
        'Most fathers of the bride do, usually at the line about their daughter as a little girl, or at the welcome to her partner. Mark those lines in your notes, and when you get there, stop, breathe and smile. The room will wait, and it will love you for it.',
        'It helps to rehearse the emotional lines out loud more than the rest. By the fifth time you say them, they lose some of their power over you, but none of their meaning for the people listening.',
      ]],
      ['Ending well', [
        'The toast is your exit, so make it clean, and agree beforehand who picks up the microphone next so there’s no awkward gap. Say what you’re about to do (“Would you all please stand”), wait for people to get up and find a glass, then give the toast in a few words with both names. Sit down straight after; don’t add a final thought. Hand the microphone to the next speaker, or to whoever is running the speeches, and enjoy the rest.',
      ]],
      ['Choosing the stories', [
        'Go through old photos and write down every story that comes to mind, then pick the two or three that show the same thing about her, such as how determined, kind or funny she is. A speech that says one clear thing is easier to follow than a list of memories.',
        'Test each story with one question: would she be happy for her new in-laws, her boss and her grandmother to hear it? If you hesitate, cut it. Childhood stories work well because they’re affectionate by nature; stories about past relationships never do.',
      ]],
      ['If you’re not the only parent speaking', [
        'Some couples ask both parents, or a mum and a dad, to give the speech together, or to speak one after the other. If you share it, split the structure: one of you does the welcome and thanks, the other the stories, and you finish with the toast together. Agree who says what, and rehearse the handovers once.',
      ]],
    ],
    mistakes: [
      'Going on too long. Six minutes feels short when you’re speaking and long when you’re listening.',
      'Embarrassing stories, in-jokes only three people understand, or anything about exes.',
      'Talking about the cost of the wedding.',
      'Forgetting the partner. The speech is about the couple, not only your daughter.',
      'Drinking too much before you speak. Have one glass, then save the celebrating for afterwards.',
    ],
    faq: [
      ['How long should a father of the bride speech be?', 'Around five to seven minutes. At a common speaking pace of about 130 words a minute, that’s roughly 650 to 900 words written down.'],
      ['When does the father of the bride speak?', 'Traditionally first, after the wedding breakfast and before the groom and best man. Some couples hold the speeches before the meal so the speakers can relax and eat.'],
      ['Who does the father of the bride toast?', 'The couple. He ends by asking everyone to stand and raise a glass to the bride and her new husband or wife, by name.'],
      ['Can someone else give the father of the bride speech?', 'Yes. A mum, both parents, a stepparent, a brother or a close friend can give it. Change the introduction to say who you are and keep the same structure.'],
      ['Should I read my speech or learn it?', 'Use notes. Cards with a few key words, or the full speech in large type, are completely normal, and nobody minds. Learning it word for word adds pressure and makes it easier to lose your place.'],
    ],
  },
  {
    path: '/guides/best-man-speech', short: 'Best man',
    title: 'Best Man Speech: Structure, Template & Tips · Toast Roll',
    h1: 'Best man speech: structure, template and tips',
    description: 'How to write a best man speech: a structure that works, a fill-in template, how to tell a story without embarrassing anyone, timings and delivery tips.',
    lead: 'The best man traditionally speaks last, which means the room expects the laughs. But the speeches people remember are the ones that are funny and kind. Here’s a structure that gets both, a fill-in template, and a test for every joke before it goes in.',
    intro: [
      'At a traditional British wedding the order is father of the bride, then the groom, then the best man. By the time you stand up, people have eaten, had a drink or two, and are ready to enjoy themselves. Your job is to entertain, to say something real about your friend, and to finish with a toast to the couple.',
      'You also have a few traditional duties: thanking the groom for his toast to the bridesmaids, on their behalf, and sometimes reading out cards or messages from people who couldn’t come. Check with the couple which of those they want.',
    ],
    structure: [
      ['Opening', '30 seconds', 'Introduce yourself and how you know the groom. One light line to relax the room.'],
      ['Thanks', '30 seconds', 'Thank the groom for his kind words about the bridesmaids, on their behalf, and compliment the couple and the day.'],
      ['Stories about the groom', '2 to 3 minutes', 'Two or three stories that are funny and that say something good about him.'],
      ['The turn', '1 minute', 'Move from jokes to sincerity: what kind of friend he is and how he changed once he met his partner.'],
      ['The couple', '1 minute', 'Something warm about his partner, and about the two of them together.'],
      ['Messages and toast', '30 seconds', 'Any messages from absent friends, then ask everyone to stand and toast the couple.'],
    ],
    template: [
      'Good evening, everyone. For those who don’t know me, I’m [your name], and I’ve known [groom’s name] since [how you met].',
      'On behalf of the bridesmaids, thank you, [groom’s name], for your kind words. They look incredible, and so does [partner’s name].',
      'When [groom’s name] asked me to be his best man, [your reaction, kept light].',
      'The first thing you need to know about [groom’s name] is that he’s [quality]. Take [occasion], when he [funny story with a kind ending].',
      'And then there was [second story], which taught me that [what it shows about him].',
      'But behind all that, [groom’s name] is [sincere quality]. When [moment you needed a friend], he [what he did].',
      'Then he met [partner’s name]. I knew it was serious when [specific sign].',
      '[Partner’s name], [something warm and specific about them]. We all think you’re [quality you admire in them], and [groom’s name] is a better man for knowing you.',
      '[Optional: I have a few messages from people who couldn’t be here today… read two or three.]',
      'So please stand and raise your glasses to the newlyweds: to [names]!',
    ],
    thank: [
      ['The groom', 'For his toast to the bridesmaids, replying on their behalf.'],
      ['The bridesmaids', 'A compliment on how they look and on everything they’ve done.'],
      ['The couple', 'For the day, the food and the invitation.'],
      ['Absent friends', 'By reading their cards or messages, if the couple has asked you to.'],
    ],
    sections: [
      ['If you’re also running the speeches', [
        'At some weddings the best man also acts as master of ceremonies, introducing each speaker and keeping time. If that’s you, keep the introductions to a sentence each, give yourself a written running order, and save your own material for your speech. Agree with the venue when to call guests to their seats and when the cake cutting follows.',
      ]],
      ['Opening without a borrowed joke', [
        'The first ten seconds decide how relaxed the room is. Skip opening lines found online and start with something true and small: how long you’ve known the groom, the moment he asked you, or a short observation about the day itself. A real detail gets a warmer laugh than a recycled one-liner.',
      ]],
      ['Props, slideshows and stunts', [
        'A single prop can work, such as a photo held up at the right moment, but check with the venue and the couple first. Slideshows need a screen, a laptop and someone to run them, and anything that relies on technology can fail with the whole room watching. If you plan one, test it at the venue earlier in the day, and have a version of the speech that works without it.',
        'Skip stunts that involve other guests without warning them, or anything that puts the couple on the spot.',
      ]],
      ['The joke test', [
        'Before a story goes in, ask three questions. Would the groom laugh, not wince? Would his partner’s grandparents follow it without an explanation? Does it end with him looking good, or at least lovable? If any answer is no, cut it.',
        'Leave out exes, stag-do stories, anything illegal, and anything that relies on the room knowing a nickname or an in-joke. The best funny stories are small and specific: the time he got lost, the hobby he took far too seriously, the meal he cooked once.',
      ]],
      ['Getting the stories', [
        'Ask his family, school friends and colleagues for a story each. You’ll hear the same traits again and again, which tells you what to build the speech around. Choose the stories that show that trait, and only use what the person was happy to share.',
        'If you haven’t known the groom since childhood, don’t pretend. Speak about the years you have known him, and borrow one early story from a parent or sibling, with credit.',
      ]],
      ['If there are two best men', [
        'Split the speech by section, not sentence by sentence: one opens and does the thanks and the first story, the other does the second story and the sincere part, and you finish the toast together. Rehearse the handover; it’s where joint speeches stumble.',
      ]],
    ],
    mistakes: [
      'Roasting the groom with no warmth in it. Affection has to come through every joke.',
      'Mentioning exes, the stag do in detail, or anything the couple’s families shouldn’t hear.',
      'Copying jokes from the internet. Guests have heard them, and they aren’t about your friend.',
      'Ignoring the partner, or making jokes at their expense.',
      'Drinking to calm your nerves. Have one drink, then speak, then celebrate.',
    ],
    faq: [
      ['How long should a best man speech be?', 'Five to seven minutes is plenty, and up to ten if it’s genuinely good. At a common speaking pace of about 130 words a minute, five to seven minutes is roughly 650 to 900 words.'],
      ['When does the best man give his speech?', 'Traditionally last, after the father of the bride and the groom. Some couples change the order, so check with them.'],
      ['Who does the best man toast?', 'The newlyweds. He ends by asking everyone to stand and raise a glass to the couple, by name.'],
      ['What should a best man not say?', 'Nothing about exes, nothing that would embarrass the couple in front of their families, no detailed stag-do stories and no jokes at the partner’s expense.'],
      ['Does the best man read out cards and messages?', 'Traditionally, yes: messages from people who couldn’t attend. Ask the couple first, and read only two or three short ones.'],
    ],
  },
  {
    path: '/guides/groom-speech', short: 'Groom',
    title: 'Groom Speech Writer & Template: Who to Thank · Toast Roll',
    h1: 'Groom speech: template and who to thank',
    description: 'Free groom speech writer: fill in the blanks and the speech writes itself. Plus a clear structure, the full list of people to thank and tips for delivery.',
    lead: 'The groom’s speech is mostly thank-yous, which makes it the easiest speech of the day to write and the easiest to get wrong by forgetting someone. Here’s a structure, a fill-in template, and the full list of people to thank, in order, plus how to make the part about your partner sound like you.',
    intro: [
      'In the traditional British order, the groom speaks second: after the father of the bride and before the best man. He replies to the father of the bride on behalf of the couple, thanks everyone who made the day happen, says something about his new wife or husband, and toasts the bridesmaids, which hands over to the best man.',
      'Many couples now speak together, or the bride speaks as well. If that’s your plan, split the thank-yous between you and keep the part about each other for yourselves.',
    ],
    structure: [
      ['Reply', '30 seconds', 'Thank the father of the bride, or whoever spoke first, for his words and for welcoming you.'],
      ['Thank the guests', '30 seconds', 'On behalf of you both, thank everyone for coming.'],
      ['Thank the families', '1 to 2 minutes', 'Your partner’s parents, then your own, and anyone who helped or contributed.'],
      ['Thank the wedding party', '1 minute', 'Bridesmaids, best man, ushers, page boys and flower girls, and anyone with a role on the day.'],
      ['Your partner', '1 to 2 minutes', 'How you met, what you love about them, and what today means.'],
      ['The toast', '15 seconds', 'Traditionally to the bridesmaids, or to the wedding party, or to absent friends.'],
    ],
    template: [
      'Thank you, [father of the bride’s name], for those kind words, and for welcoming me into your family.',
      'On behalf of my wife/husband and me, thank you all for being here today. [Short line about guests who travelled.]',
      '[Partner’s parents’ names], thank you for [what your partner’s parents did], and for raising [partner’s name]. I promise to [light promise].',
      'Mum and Dad, thank you for [what they did for you, specifically]. I wouldn’t be standing here without you.',
      'Thank you to [anyone else who helped or contributed], and to [venue or suppliers who went above and beyond].',
      'To our bridesmaids, [bridesmaids’ names]: thank you for [what the bridesmaids did]. To [best man’s name], thank you for [what he did]. I’m slightly nervous about what you’re about to say. And to our ushers, [ushers’ names], thank you for [what the ushers did].',
      'Most of all, [partner’s name]. When we met at [place], [what you noticed]. Since then [what you love, with one small example].',
      'Today, [what this day means to you].',
      'Please stand and raise your glasses to [the bridesmaids / our wedding party]. To [the bridesmaids]!',
    ],
    thank: [
      ['The father of the bride (or first speaker)', 'Reply to his speech, warmly and briefly.'],
      ['The guests', 'On behalf of both of you, for coming and for any gifts.'],
      ['Your partner’s parents', 'For their welcome, their help and raising your partner.'],
      ['Your own parents', 'For everything; this is often the most moving moment of the speech.'],
      ['Anyone who contributed', 'Grandparents, godparents or friends who helped with money or time, without mentioning amounts.'],
      ['The wedding party', 'Bridesmaids, best man, ushers, children with roles, readers and witnesses.'],
      ['Suppliers who went beyond', 'A one-line thank you to the venue team or a supplier is a kind touch.'],
      ['Your partner', 'Last, and properly.'],
    ],
    sections: [
      ['Ending on the toast', [
        'The traditional groom’s toast is to the bridesmaids, and it neatly hands over to the best man, who replies on their behalf. If your wedding party is mixed, toast them all by name or as a group. Say what you’re about to do, give people a moment to stand and find a glass, and keep the toast itself to a few words.',
      ]],
      ['Speaking together as a couple', [
        'If you’re giving the speech together, decide who says what in advance. One simple split: one of you thanks the families and guests, the other thanks the wedding party, and you each finish with a few lines about the other. Stand close together, share one microphone or have two, and agree on a signal for the handover.',
        'A joint speech should still be five to seven minutes, not twice as long.',
      ]],
      ['If public speaking isn’t your thing', [
        'Plenty of grooms dread this part. Keep the speech short and mostly thank-yous, which are easy to read from cards. Practise it in front of one person you trust, and ask them only one question: was there any part where they stopped listening? Cut that part.',
        'On the day, take a breath before your first line, look at your partner when you get to the part about them, and remember that everyone in the room is on your side.',
      ]],
      ['Making the part about your partner your own', [
        'This is the bit people remember. Skip the general compliments and pick one or two specific things: the moment you knew, a habit you love, something they did for you that nobody else saw. Small, true details move a room more than big claims.',
        'It’s fine to get emotional. Pause, take a breath, have a sip of water and carry on. Guests are on your side.',
      ]],
      ['Keeping the thank-yous from dragging', [
        'A long list of names can lose the room, so group people (“our ushers, Sam, Leo and Raj”) and give each group one specific line rather than a sentence per person. Put the thank-yous on cards in the order you’ll say them, so you don’t miss anyone.',
        'If you’re giving gifts or flowers to parents or the wedding party, hand them over during the thank-yous, and ask an usher to have them ready behind you.',
      ]],
    ],
    mistakes: [
      'Forgetting someone. Write the thank-you list first and have your partner check it.',
      'Reading a long list of names without a word about why you’re thanking them.',
      'Rushing the part about your partner because it feels exposing. It’s the heart of the speech.',
      'Trying to out-joke the best man. A few light lines are plenty.',
      'Mentioning money, or comparing families.',
    ],
    faq: [
      ['How long should a groom speech be?', 'About five to seven minutes. The thank-yous take time, so keep each one short and specific. At about 130 words a minute, that’s roughly 650 to 900 words.'],
      ['Who does the groom thank in his speech?', 'The father of the bride for his speech, the guests, both sets of parents, anyone who contributed, the wedding party, and finally his partner.'],
      ['Who does the groom toast?', 'Traditionally the bridesmaids, which hands over to the best man. Many grooms now toast the whole wedding party, or absent friends.'],
      ['Can the bride and groom give a speech together?', 'Yes, and it’s increasingly common. Split the thank-yous between you and each say something about the other, then finish with a joint toast.'],
      ['Should the groom’s speech be funny?', 'A little, if that’s you, but it doesn’t need to be. Sincere and specific is what works for the groom; the best man brings the laughs.'],
    ],
  },
  {
    path: '/guides/maid-of-honour-speech', short: 'Maid of honour',
    title: 'Maid of Honour Speech: Template & Tips · Toast Roll',
    h1: 'Maid of honour speech: template and tips',
    description: 'How to write a maid of honour speech: a structure, a fill-in template, stories that work for the whole room, how long to speak and the mistakes to avoid.',
    lead: 'The maid of honour speech isn’t part of the oldest British running order, but it’s now a common and much-loved addition. That gives you freedom: there’s no set formula to follow. Here’s a structure that works, a fill-in template, and how to choose stories the whole room will enjoy.',
    intro: [
      'Traditionally the speeches are the father of the bride, the groom and the best man. When a maid of honour (or chief bridesmaid) speaks too, she usually goes before the best man or straight after him. Ask the couple where they’d like you, and how long they’ve planned for the speeches overall.',
      'Your role is a mix of best friend and host: say something real about the bride, welcome her partner, and give the room a few laughs without stealing the best man’s thunder. If you’re a man of honour, or a sister, or there are two of you, the same structure works.',
    ],
    structure: [
      ['Introduction', '30 seconds', 'Who you are and how you know the bride.'],
      ['How you met', '1 minute', 'The story of your friendship, in brief, with one detail people will picture.'],
      ['Who she is', '2 minutes', 'Two short stories that show her best qualities.'],
      ['Her partner', '1 minute', 'When you knew they were right for her, and a welcome.'],
      ['The two of them', '30 seconds', 'What they’re like together, and a wish for them.'],
      ['The toast', '15 seconds', 'Ask everyone to stand and toast the couple.'],
    ],
    template: [
      'Hello, everyone. I’m [your name], and I’ve had the privilege of being [bride’s name]’s [best friend/sister] for [number] years.',
      'We met [where and how], when [a detail that paints the picture]. I knew straight away that [what you knew about her].',
      'If you know [bride’s name], you know she’s [quality]. Like the time she [story].',
      'She’s also the person who [second quality, with a short example], and that’s why so many of us in this room [what she means to people].',
      'Then along came [partner’s name]. I knew [he/she/they] was the one when [specific sign].',
      '[Partner’s name], [something warm and specific]. Thank you for [what they bring to her life].',
      'Watching the two of you together, [what you see]. I hope [wish for them].',
      'So please raise your glasses to [bride’s name] and [partner’s name]!',
    ],
    thank: [
      ['The couple', 'For asking you, and for including you in the planning.'],
      ['The other bridesmaids', 'A quick, warm mention of everyone you worked with.'],
      ['The bride’s family', 'If they’ve been part of your life, a line for them is lovely.'],
    ],
    sections: [
      ['Including the bridesmaids', [
        'You speak for the whole bridal party as well as yourself. Mention the other bridesmaids by name, and if you’ve organised the hen do together or shared a story about the bride, credit them. Some maids of honour ask each bridesmaid for one word that describes the bride, then use those words in the speech, which makes everyone feel part of it.',
      ]],
      ['If you live far away or haven’t seen her much lately', [
        'Friendships change shape, and nobody expects you to know every detail of the past year. Talk about the friendship you have and what she means to you, and ask her partner or family for one recent story to bring the speech up to date. Credit them when you tell it.',
      ]],
      ['Short on stories? Prompts to get you started', [
        'Write quick answers to these, then pick the two that show the same thing about her:',
        'What did she do the first time you met? What does she always do that nobody else would? When did she turn up for you when it mattered? What is she brilliant at that she never talks about? What’s the worst idea she ever talked you into, and how did it end? When did you realise her partner was here to stay?',
        'You won’t use most of the answers. The point is to find the one quality that runs through them, and build the speech around it.',
      ]],
      ['If you’re nervous', [
        'Keep it short and keep your notes in your hand. Four minutes said calmly beats eight rushed ones. Practise out loud, standing up, at least three times, once in the shoes you’ll wear on the day.',
        'Pick two friendly faces in different parts of the room and look at them in turn. When you reach the part about the bride, look at her. If your voice wobbles, pause; it reads as feeling, not nerves.',
      ]],
      ['Reading the room', [
        'Watch the room as you go. If the speeches are running long, or a story clearly isn’t landing, it’s fine to skip a section, and nobody but you will know. Mark one story in your notes as optional before the day, so you know what to drop without losing your place. Then go straight to the part about the couple and the toast, which is the bit everyone remembers.',
      ]],
      ['Choosing stories that work for everyone', [
        'Your stories are probably from school, university, flat shares and nights out. Pick the ones that show who she is rather than what you got up to. A good test: would she be happy for her new in-laws and her grandparents to hear it?',
        'Give context in one line (“in our second year, when we lived above a chip shop…”) so people who weren’t there can picture it. Then get to the point quickly.',
      ]],
      ['Working with the best man', [
        'Swap outlines a week before. You don’t want the same story twice, or two speeches that end on the same joke. Agree who reads any messages from absent friends.',
      ]],
    ],
    mistakes: [
      'In-jokes that only your friendship group understands.',
      'Stories about exes, or anything the bride would rather her new family didn’t hear.',
      'Making it about you. Your friendship is the frame; the bride and her partner are the subject.',
      'Forgetting the partner, or mentioning them only in the toast.',
      'Running over time. Four to six minutes is plenty when there are several speeches.',
    ],
    faq: [
      ['How long should a maid of honour speech be?', 'Four to six minutes, especially when there are several speeches. At about 130 words a minute, that’s roughly 520 to 800 words.'],
      ['When does the maid of honour speak?', 'There’s no fixed slot. Often she speaks before the best man or straight after him. Ask the couple where they’d like you.'],
      ['Is a maid of honour speech traditional in the UK?', 'It isn’t part of the oldest running order, which is father of the bride, groom and best man, but it’s now common, and many couples ask for one.'],
      ['Who does the maid of honour toast?', 'The couple. Finish by asking everyone to stand and raise a glass to them, using both names.'],
      ['Can two maids of honour share a speech?', 'Yes. Split it by section, such as one telling how you met and the other the stories, then give the toast together. Rehearse the handover once.'],
    ],
  },
];

// Shared by all four guides.
export const STEPS: string[] = [
  'Ask the couple how long they’d like you to speak, and where you are in the running order.',
  'Brainstorm for twenty minutes: every story, quality and memory that comes to mind. Don’t judge yet.',
  'Pick one thing to say about the person, and the two or three stories that show it best.',
  'Write a first draft using the structure above, without polishing.',
  'Read it aloud and time it. Cut anything that runs long or needs explaining.',
  'Show it to one person who knows the couple well, and ask what they would cut.',
  'Print the final version in large type, a week before the wedding.',
];

export const DELIVERY: string[] = [
  'Print your speech in large type, or write key words on cards, and number them. Notes are normal; nobody expects you to learn it.',
  'Read it aloud three or four times in the week before, timing yourself. If it runs long, cut whole stories rather than rushing.',
  'Speak slower than feels natural. Nerves speed everyone up, and a room needs time to laugh.',
  'Look up at the end of each sentence and find a friendly face. You don’t need to make eye contact with every table.',
  'Hold the microphone close to your chin and keep it there, even when you turn to look at the couple.',
  'Have a glass of water within reach, and one drink, not three, before you speak.',
  'Pause before the toast, so people have time to stand and find their glasses.',
];
