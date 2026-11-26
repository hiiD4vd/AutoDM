// The 10 CreatorFlow automations of @promptedsite, read (not changed) from app.creatorflow.so on 2026-12-08.
// Imported as DRAFTS: nothing runs until you press "Mulai automasi" in /admin.
const IMG = 'https://creatorflow-automation-images.s3.eu-west-1.amazonaws.com/automation-images/6af13e3e01f32c16704d9c34/';
const PUB_DEFAULT = ['Thanks! Please see DMs.', 'Sent you a message! Check it out!', 'Nice! Check your DMs!'];
const FOLLOW =
  "Hey! I'm an intern at Prompted Site. My boss told me to get 10k followers before end of this month. Please help me reach this goal by following this account. \n\nClick and I’ll send you the template 👇";
const FOLLOW_SHORT =
  "Hey! I'm an intern at Prompted Site. My boss told me to get 10k followers before end of this month. Please help me reach this goal by following this account. \n";
const PROFILE = 'https://instagram.com/promptedsite'; // CreatorFlow had instagram.com/creativaimaestros; changed on request
const TEMPLATE_3D =
  "Hey! Here's the link yHere’s the exact interactive 3D template from PromptedSite  🚀\n\nOpen the template below, copy the prompt into Claude Code, then customize the visuals, objects, colors, and copy to make it yours.\n\nFollow @promptedsite for next prompt requested:";
const GALLERY =
  'Here it is 🚀\n\nBrowse the PromptedSite gallery and choose the experience you want to build.\n\nPick a design, copy the detailed prompt, paste it into your AI coding tool, then customize the source code and assets to make it yours.';

const cf = (id, name, postId, img, keywords, dmText, links, opts = {}) => ({
  id: `cf-${id}`,
  name,
  status: 'draft',
  postMode: 'specific',
  mediaIds: [postId],
  posts: [{ id: postId, thumb: IMG + img, caption: name }],
  keywordMode: keywords ? 'specific' : 'any',
  keywords: keywords ?? [],
  publicReply: true,
  replyLines: opts.pub ?? PUB_DEFAULT,
  step: { type: 'follow', text: opts.follow ?? FOLLOW, buttonLabel: 'Following', profileUrl: PROFILE },
  dmText,
  links: links.map(([title, url]) => ({ title, url })),
  oncePerUser: false,
  lang: 'en',
});

export default [
  cf('energy', 'Energy Drink template', '18113664809133108', '0532ef29-4f4b-4a7f-b1b1-f734781dc9ec.jpeg', ['energy'],
    'Hey! ⚡\n\nWant the exact 3D Energy Drink template from the Reel?\n\nTap below and I’ll send it over.',
    [['Get the template ⚡', 'https://promptedsite.com/t/energy-drink-experience']]),
  cf('rolex', 'Rolex watch template', '17988645798120702', 'baa8933c-abfc-495e-a04e-346ac653f1e4.jpeg', ['rolex'],
    'Here’s the exact luxury watch website template from the Reel ⌚\n\nPaste the prompt into Claude Code, customize the products, colors, content, and branding — then make it yours.\n\nFollow @promptedsite for the next template.',
    [['Get Rolex Template ⌚', 'https://promptedsite.com/t/interactive-3d-watch-experience'], ['Explore More Prompts', 'https://promptedsite.com/gallery']],
    { pub: ['Your Rolex template is in your DMs ⌚', 'Sent you a message! Check it out!'] }),
  cf('food', '3D Food template (Part 02)', '18133420591892013', 'c27d8c59-2039-4deb-9efa-bd420e42e268.jpeg', null,
    'Here’s the exact interactive 3D Food Experience template from Part 02 🚀\n\nhttps://promptedsite.com/t/interactive-3d-food-experience\n\nPaste the prompt into Claude Code, let it build, then customize the colors, objects, text, and interactions to make it yours.\n\nFollow @promptedsite so you don’t miss Part 03.',
    [['Get the template 🚀', 'https://promptedsite.com/t/interactive-3d-food-experience']]),
  cf('armor', 'Futuristic Armor template (Part 05)', '18151779319482922', '874daf50-55cb-49c7-b9f2-ce4fba62a7db.jpeg', null,
    'Here’s the exact Futuristic Armor Experience template from Part 05 ⚡  \n\nIt includes the complete prompt and editable source code for the interactive Three.js experience. Open the link, sign in, and start customizing it for your own project.',
    [['The Armor template', 'https://promptedsite.com/t/futuristic-armor-experience']],
    { pub: ['Sent! Check your DMs and follow the steps 🚀', 'The armor template is waiting in your DMs 👀', 'Just sent you the instructions. Check your DMs ⚡'] }),
  cf('audio-any', 'Immersive Audio template (semua komentar)', '17998455696028495', '10250592-d8dc-4ca8-be6f-25e0a605e382.jpeg', null,
    'Here’s the Immersive Audio Experience template from the Reel 🎧\n\nYou’ll find the prompt and source code on the template page. Check it out and make it your own!',
    [['Explore template', 'https://promptedsite.com/t/immersive-audio-experience']]),
  cf('earbuds', 'Earbuds → Immersive Audio', '18086265485339473', '02520c5d-3d1f-431c-a454-db0a6c885031.jpeg', ['earbuds'],
    GALLERY, [['Template Link', 'https://promptedsite.com/t/immersive-audio-experience']]),
  cf('flavor', 'Flavor → Gallery', '18158174704535397', 'bd53a53a-0430-40ec-a7bb-d9db43573fbe.jpeg', ['flavor'],
    TEMPLATE_3D, [['Open Template 🚀', 'https://promptedsite.com/gallery']]),
  cf('animate', 'Animate → Gallery', '18236075434322289', 'cb38216e-134c-4a2d-80b2-8466edab8aea.jpeg', ['animate'],
    GALLERY, [['Browse PromptedSite', 'https://promptedsite.com/gallery']],
    { pub: ['Sent it ⚡ Check your DMs!', 'The link is waiting in your DMs 🚀', 'Check your DMs. You’re going to like this one 👀'] }),
  cf('affiliate', 'Affiliate program (link)', '18031742636863444', 'fd3c750a-c949-4bfa-9826-be872c7c694b.jpeg', ['link'],
    'Here it is 🧪\n\nJoin the PromptedSite affiliate program and get your own referral link.\n\nPick the 3D demo videos you want to post, share them with your link, and earn 10–25% every time someone buys or renews.',
    [['affiliate links', 'https://promptedsite.com/affiliate'], ['Affiliate FAQ', 'https://promptedsite.com/affiliate#faq']],
    { follow: FOLLOW_SHORT }),
  cf('scroll3d', 'Scroll-driven 3D template', '18471383692189554', '19803b50-e67c-4af4-9a8d-394d249ae882.jpeg', ['promptedsite', 'prompted site'],
    TEMPLATE_3D, [['Open Template 🚀', 'https://promptedsite.com/t/scroll-driven-3d-experience']]),
];
