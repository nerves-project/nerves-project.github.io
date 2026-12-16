---
title: From 5 minutes to 0.4 seconds per NFC tag with Nerves at TAGBASE
date: 2026-12-12
weight: 1
tags:
  - case

# The case study header and the card on /cases/.
company: TAGBASE
industry: NFC authentication
heading: From 5 minutes to 0.4 seconds per NFC tag
card_title: Optimizing cryptographic provisioning with Nerves and agents
description: >-
  TAGBASE sells NFC tags that are checked cryptographically on every tap. They
  built their own tag-writing machines on Nerves, and went from 5 minutes per
  tag by hand to 0.4 seconds enabling real scale.
summary: >-
  TAGBASE configures its NFC tags with machines they built on Nerves: from 5
  minutes per tag by hand to 0.4 seconds.
product: Cryptographically verified NFC tags
uses: Nerves, Phoenix LiveView, Erlang distribution
---

{{< gadget name="tagbase" place="backdrop" mode="sketch" machine="v3" width="min(1320px, 100%)" height="1000px" />}}

At midnight on a balcony in Austria Manuel Mertl felt tears welling up. This could work.

He'd come up with the business idea of cryptographically verifying the authenticity of goods
working on win imports. Legend has it that there is more Bordeaux wine sold in China than
is made. Counterfeit luxury goods are a really common occurence and verifying that what you
bought is authentic is increasingly difficult.

Tagbase was created with the idea that cryptographically verifiable NFC tags would let buyers
know the authenticity of their goods.

NXP had a modern NFC chip with a good security story. Manuel asked his friend of 20 years,
Mario Uher, to prove out the technical story. They got the software tooling, they learned how
to provision the chips. But there was a major issue. With the GUI software provided it took
a trained operator 5 minutes to provision a single chip.

If this was to be a startup venture it couldn't build on a process that wouldn't scale. The
per-unit cost would inflate due to provisioning labor cost. The main scaling constraint would
be people laboring at an error-prone GUI configuration application.

They talked to providers with NFC programming machines and operations in the US and China.
None of them handled this more secure NXP part. There was no easy path forward. There was
only the hard one. "F* it, I'm going to reverse engineer the software", Mario recounted
his determination to me during our call.

> “F* it, I'm going to reverse engineer the software.”
>
> — Mario Uher, CTO, on the way home from a meeting with Manuel in Vienna

He vanished for a week. He says his wife said he was completely absent from reality during
the work. Mind full of chip provisioning commands. The first version was in Java and ran on
a Raspberry Pi with an NFC hat. And it worked.

How well did it work? 1.5 seconds per tag.

This was the news that left the CEO of the fledgling company teary-eyed on his balcony in the
middle of the night. From 5 minutes to 1.5 seconds.

## V1

This work was the foundation for the V1 machine. A prototype of automating the process for 
programming the tags.

{{< gadget name="tagbase" place="bleed" machine="v1" ratio="3/2" ratio_mobile="4/3" />}}

Mario had plenty of prior Elixir experience and he had actually shipped with Nerves before when
he helped his nephew automate tomato-growing for his diploma project. This device 

- Mario had shipped on Nerves before: around 2019, a tomato-growing machine for his nephew's HTL diploma project
- Debut at the Cardano Summit, Dubai, 23 to 24 Oct 2024
  - Pi 3 + PN532 in a custom TAGBASE case
  - The first cases had the logo flipped; Manuel still has one
- Then the iPhone sent the same APDUs
  - The logic moved to the backend; the Pi became a relay
  - iOS app: Mario's first fully vibe-coded project; Android app a port of it, for try-before-you-buy

## The company

- TAGBASE: NFC tags that are checked cryptographically on every tap
  - Chip: NXP NTAG 424 DNA
- Mario Uher, CTO. Manuel Mertl, CEO and co-founder
  - Friends for over 20 years
- Mario joined in February 2024
- Volume: tens of thousands to millions of tags

## Configuring tags by hand (Feb to summer 2024)

- 5 minutes per tag; 3 with practice
- NXP's Java config app, now deprecated; its successor is even more complicated
- Encrypted and plain commands; each authentication a separate UI step
- The UI forgot the authentication, so it had to be done again and again
- macOS shortcuts did not work

## No supplier, so their own machine (summer 2024)

- Five minutes per tag cannot work at their volume
- Providers in the US, China and elsewhere said yes; then their engineers said no to the NTAG 424 DNA
- Knew early they would need many machines: Elixir and Nerves fit that from the start
- First tries
  - uTrust 3700 F USB reader: pain on the Mac
  - Linux on an old Raspberry Pi: the same pain, only different
  - Then the PN532 NFC head


## One week to the first demo (end of Aug / Sep 2024)

- Before AI agents
- Button by button: high-school Java, dormant for 20 years
  - Press a button, read NXP's log, rebuild it against the NTAG 424 DNA docs
  - Implemented the chip's three communication and authentication modes
  - The docs had errors
- The CRC32 wall: nothing matched
  - [crccalc.com](https://crccalc.com) computes every variant; the correct value was there, reversed
  - [CyberChef](https://gchq.github.io/CyberChef/) helped too; ChatGPT could not
- The chain: Elixir dashboard → Erlang's Java connector (JInterface) → the rebuilt Java app → Pi + PN532
  - One click in the live Elixir dashboard configured a real tag on another device
- End of the week: Manuel on the balcony with tears in his eyes, the first time he believed they could do it

## A proper device on Nerves (autumn 2024)

- 1.5 s per tag, down from 5 minutes
- Mario had shipped on Nerves before: around 2019, a tomato-growing machine for his nephew's HTL diploma project
- Debut at the Cardano Summit, Dubai, 23 to 24 Oct 2024
  - Pi 3 + PN532 in a custom TAGBASE case
  - The first cases had the logo flipped; Manuel still has one
- Then the iPhone sent the same APDUs
  - The logic moved to the backend; the Pi became a relay
  - iOS app: Mario's first fully vibe-coded project; Android app a port of it, for try-before-you-buy

## The machines


### V1

- 1 s per tag
- A NEMA 17 stepper and its toothed belt from an old 3D printer; both still live in V1
- Endless tape: A4 stripes taped together, with five tags
  - Never locked, so they can be rewritten
- Moves back and forth, finds the chip, reacts, writes
- Limit: a GPIO pin conflict, no second motor while the NFC HAT is on

### V2 (winter and spring 2026)

{{< gadget name="tagbase" place="bleed" machine="v2" ratio="3/2" ratio_mobile="4/3" />}}

- A real NFC roll
- The PN7160 board straight from NXP, on I2C: much faster than the PN532
- Writes with the tape standing still: about 400 ms per write, under 500 ms for sure
  - “That made me confident we could go even faster.”
- The machine the FFG funds
- Designed at home and in about five sessions at the accent Makerspace in Tulln, with guests from industry and a Slovak university

### V3 (summer and autumn 2026)

{{< gadget name="tagbase" place="bleed" machine="v3" ratio="3/2" ratio_mobile="4/3" />}}

- The NXP board blocked the pins for the second motor driver: V3 uses a loose ELECHOUSE PN7160 module on cables
- The roll turned horizontal: the tags rest on a disc and gravity handles the slack
- Started in summer, not full-time

## “Improve the code”: V3 and the agent

- Claude Code on a Mac Mini, with the machine's telemetry, told to “improve the code”
  - Motor speeds from 300 to 2,500 Hz (2,500 Hz was 5.8% faster than 2,000 Hz, with no more unwritten chips)
  - Chip detection by the PN7160's RF field strength in place of timeouts
  - I2C from 100 to 400 kHz
  - At least five rounds per change on a test roll of 687 chips
- An old iPhone was the agent's eyes; the telemetry was more useful than the camera
- Result, 1 Dec 2026, on the lab test roll
  - 687 of 687 tags in 274 s, about 0.40 s per tag with tape movement
  - 6 of 6 rounds clean, no retry
  - 365 ms steady cycle per tag; 255 ms of it the NFC write
  - No cloud verification in that test; the FFG target is under 1.5 s per tag with cloud verification
- 5 min (by hand) → 1.5 s (first Pi) → 1 s (V1) → 0.4 s (V3)
- Scaling out: a million tags still hits physics, so they build more machines and split the work
  - Elixir makes that easy; Nerves and 3D-printed parts keep each machine cheap

## Firmware from the browser

- A LiveView upload form: `Phoenix.LiveView.UploadWriter` streams each chunk over distributed Erlang into `Fwup.Stream` on the Pi
  - No temp file; then the Pi reboots
  - About 30 lines of code
- Posted on X on 14 Nov 2024, updating from a Fly.io instance; thanks to José Valim and Chris McCord
  - 3,431 views, 59 likes
  - Also on Elixir Forum: “Phoenix UI based firmware updates?”
- Christmas Eve 2025: updated a Pi at home in Austria from Lanzarote

> “The fact that you just need ~30 lines of code and a LV to update the firmware of a @NervesProject-powered Raspi from your @flydotio instance is completely bonkers!”
>
> — Mario Uher, on X, 14 Nov 2024

## Cmd+S, live on the Pi

- Tired of `mix upload` after every change
- Told an agent to look at Phoenix's code reloader and build the same for the device
- How it works
  - A `FileSystem` watcher sees the save
  - `Code.compile_file` on the Mac
  - `:erpc.multicall` with `:code.load_binary` into the running app on every connected Pi
  - A second multicall logs “⚡️ Reloaded Module” on each Pi
  - The real module picks the target devices from `WRITER_RELOAD`
- Productivity went up “by a thousand”
- Open question from Mario: should this be part of Nerves?
  - Prior art: IEx `nl`, kentaro's `mix upload.hotswap`, Connor Rigby's unfinished reactor POC, the Nerves Devtools VS Code extension
  - None of them watches files and pushes on every save

## The killer feature

- Telemetry + AI + “improve this”
- Elixir and Nerves built the puzzle pieces long before they were needed
- Now they combine them and let the AI fly

{{< gadget name="tagbase" place="bleed" mode="view" machine="v3" ratio="3/2" ratio_mobile="1/1" />}}
