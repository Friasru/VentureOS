# stopwatch — script and shot list (round 2)

Topic: a guy finds a magic stopwatch that freezes time for everyone except him; every frozen second ages him 1 year.
Reference: the owner's format B reels (docs/video-reference-style.md): narrator plus distinct character voices, act-by-act
music, ambience beds, SFX on every action. Original story, characters and wording. 58.7 s, 1080x1920, 30 fps.

## Hook options
1. "Every second I freeze time costs me 1 year of my life." — clear rule, but gives the premise away with no open question.
2. "I found a stopwatch that stops the whole world." — curiosity, but no stake.
3. **"I'm 25. 60 seconds from now, I'll be 85."** — chosen: two exact numbers and a countdown stake, plus an open loop
   (how?) that closes at the 85 beat. The numbers now match the rule: the freezes add up to 3+2+10+5+20+20 = 60 s = 60 years.
   Visual: young close-up snaps to the 85-year-old close-up on "85"; the tracker shows 85 YRS in red there.

## Loop
The last line, "Now look at me.", plays over the hook framing (young hero, watch raised) and leads straight into
"I'm 25." The light music theme returns for the last 1.8 s, so the replay is seamless.

## Voices (ElevenLabs eleven_v3, original lines)
| who | voice (premade unless noted) | line | delivery |
|---|---|---|---|
| narrator | owner's configured narrator voice (ELEVENLABS_VOICE_ID, a clone) | the narration below, 11 takes | cocky hook, curious discovery, smug clicks, sad at the girl, tired near-whisper at "My hair is white", hushed engraving, relieved ending |
| boss | Adam | "You're late AGAIN! Do you—" | shouting, cut off mid-word by the click |
| kid | Jessica | "Whoa! How did I not fall?" | gasp, excited |
| lady | Matilda | "Hey! My purse!" | screaming; the click freezes her |
| girl | Sarah | "Who... wrote this?" | soft, surprised |
| whisper | Callum | "Turn the crown... backwards." | whisper over the engraving |

Narrator takes are joined by `assemble_vo.py` with silent slots for the character lines and 0.45 s of air before
"Then the girl", "My hair" and "So I did". 134 narrator words over 57.5 s (2.3 words/s overall).

## Music (ElevenLabs Music, five original sections cut by `assemble_music.py`)
light and curious 0-14.4 s → driving caper 14.4-39.0 s → sad solo piano 39.0-49.2 s → dark drone and rise 49.2-54.5 s →
bright orchestral swell 54.5-56.9 s → light theme returns 56.9-58.7 s. Ducked under the narrator and every character line.

## Ambience and foley
Round 3: bright street bed (tire hiss, voices, birds, a passing car) and office bed (typing, phone, AC hiss), about 10 dB under the narrator; each bed hard-cuts to silence on every click and comes back on every
unfreeze. Crowd footsteps until each freeze, the hero's sprint footsteps through the late-for-work clip, crown ratchet.

## Tracker
Age at the top: 25 YRS, 85 YRS in red over the old face in the hook, 25 again for the story. Each freeze rolls it up
year by year to the spoken age (28, 30, 40, 45, 65, 85). The crown turn rolls it back to 25, landing on the face swap.

## Shot list
| # | clip | cut on | set | cast / face | action | camera |
|---|------|--------|-----|-------------|--------|--------|
| 1 | hook | 0 | street | hero 25, smug grin, holds watch | head tilt | 45 mm close-up, creep |
| 2 | hook_old | "85" | street | hero 85, worried | shock, tremble | same framing |
| 3 | find | "this morning" | street | hero 25 bends to the watch | look, reach | wide |
| 4 | click | "I clicked" | macro | watch in hand | button press, hand stops | macro |
| 5 | freeze | "the whole world" | street + crowd + ball | crowd walking | crowd and ball freeze on "froze" | wide |
| 6 | reflection | "then, my reflection" | through a shop-window pane | hero 25 | gray hair pops, double take | close-up through glass |
| 7 | rule | "every second" | macro | watch | ticking, slam zoom | macro |
| 8 | late | "late for" | street + crowd | hero sprints | world freezes, he keeps running | side wide |
| 9 | bus | "a bus" | street + bus + splash | hero 28 | splash frozen mid-air, he steps aside | wide |
| 10 | boss | "my boss" | office | boss yelling, hero 30 leans back | flail, lip flap | medium |
| 11 | boss_cu | boss line | office | boss mid-yell | the click freezes him mid-word | close-up |
| 12 | donut | "I ate" | office | hero 35, 3/4 to camera | bites the donut | medium |
| 13 | kid | "a kid" | street | kid on a tipping bike, hero 40 | bike freezes mid-fall | wide |
| 14 | catch | "I caught" | street | hero 43 holds the kid, both faces clear | carries him | wide |
| 15 | kid_cu | kid line | street | kid in his arms, world back on | kid talks, hero nods | 3/4 close-up |
| 16 | thief | "a thief" | street | thief runs off with a magenta purse, lady screams | run | wide |
| 17 | lady_cu | lady line | street | lady screaming | the click freezes her | close-up |
| 18 | purse | "I took" | street | thief, hero 55, lady apart | purse: thief's hand → hero (held high, push-in on "took it back") → lady's raised hands | wide, push-in, follow pan |
| 19 | girl | "then the girl" | street + bus | girl leaving, hero 65 | world freezes | medium |
| 20 | letter | "I wrote" | street + bus | hero 75 writes, hands the letter | write, give | medium |
| 21 | girl_cu | girl line | street | girl reads the letter, world back on | talks, smiles, looks around | close-up |
| 22 | old | "my hair" | street bench | hero 85, cane | slump, cane hand trembles, head shake | high 3/4 |
| 23 | words | "then I saw tiny" | macro | old hand, wrist and hoodie cuff | the wrist turns the watch over: face, then the engraved back | macro, slow push |
| 24 | engrave | "on the back" | macro | engraving "TURN THE CROWN BACKWARDS" | glint sweeps across the gold; whisper starts | dolly in |
| 24b | eyes | whisper "backwards" | street | hero 85 close-up | eyes widen, head snaps up | close-up, lens punch, push |
| 25 | crown | "so I did" | macro | thumb and finger turn the crown | crown spins backwards, curved arrow draws | macro from above |
| 26 | rewind | "every year" | street | hero 85 → 25 swap | flash, swap, shake | close-up |
| 27 | loop | "now look" | street | hero 25, smug, watch raised | ends on the hook's opening frame | 45 mm close-up |
