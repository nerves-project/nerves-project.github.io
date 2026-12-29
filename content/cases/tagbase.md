---
title: From 5 minutes to 0.4 seconds per NFC tag with Nerves at TAGBASE
date: 2027-01-01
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
working on wine imports. Legend has it that there is more Bordeaux wine sold in China than
is made. Counterfeit luxury goods are a really common occurence and verifying that what you
bought is authentic is increasingly difficult.

Tagbase was created with the idea that cryptographically verifiable NFC tags would let buyers
know the authenticity of their goods.

The chip vendor NXP had a modern NFC chip with a good security story. Manuel asked his friend
of 20 years, Mario Uher, to prove out the technical story. They got the software tooling, they
learned how to provision the chips and once provisioned correctly the chips did their job well.
But there was a major issue. With the GUI software provided it took a trained operator 5
minutes to provision a single chip.

If this was to be a startup venture it couldn't build on a process that wouldn't scale. The
per-unit cost would inflate due to provisioning labor cost. The main scaling constraint would
be people laboring at an error-prone GUI configuration application.

They talked to providers with NFC programming machines and operations in the US and China.
None of them handled this especially secure NXP part. There was no easy path forward.
Only a hard one. "F* it, I'm going to reverse engineer the software", Mario recounted
his determination to me during our call.

> “F* it, I'm going to reverse engineer the software.”
>
> — Mario Uher, CTO, on the way home from a meeting with Manuel in Vienna

He vanished for a week. He says his wife said he was completely absent from reality during
the work. Mind full of chip provisioning commands. The first version was in Java and ran on
a Raspberry Pi with an NFC hat. And it worked.

How well did it work? 1.5 seconds per tag.

This was the news that left the CEO of the fledgling company teary-eyed on his balcony in the
middle of the night. From 5 minutes to 1.5 seconds. This took the venture from theoretically
possible to physically possible.

## V1

This work was the foundation for the V1 machine. A prototype of automating the process for 
programming the tags.

{{< gadget name="tagbase" place="bleed" machine="v1" ratio="3/2" ratio_mobile="4/3" />}}

Mario had plenty of prior Elixir experience from the telecom world and he had actually shipped devices with Nerves 
before. He had helped his nephew automate tomato-growing for his diploma project. This device
was a fair bit more involved with motor control and that NFC HAT (the PN532) fighting for pins, a bunch of
3D-printed hardware as well as 3D-printer hardware. NEMA 17 stepper motors and a toothed belt from
and old 3D printer drove the first prototype. The first proof of concept operated on strips of paper
cut from A4 paper and taped together with some tags taped on. The weren't locked so the could be
written again and again, showing the device in operation.

It made its debut at the Cardano Summit in Dubai during October of 2024.

Following on the reverse engineering for the machine was the mobile app. iPhone first, followed
by Android. These were ports of the reverse engineering effort using agents to the native
NFC implementations of the platforms. This allows Tagbase customers to provision easily themselves
and try the product propery before buying and could also be a provisioning method for small-scale
customers. The reverse engineering happened before agents were a real factor. The apps were the
first efforts where the company could really leverage them in the development.

Because the reverse engineering was done in Java the project also ended up using Erlang's rather
thorough Java interop (JInterface). The Elixir app used that to talk to the Java app and that let
the Elixir backend and UI tell the Pi to provision a new chip in a single click.

### V2

The second version of the device in collboration with with the accent Makerspace in Tulln, guests from industry and the University of Technology in Bratislava (STU). As well as a lot of work in the ad-hoc workshop at home.
It was designed to work with the real rolls of chips as delivered from NXP. Meaning it went from
demo to something that could be deploy.

The PN532-based HAT was replaced with the PN1760 board (also from NXP) which could work much faster.
That board could do a write in 400ms with the tape standing still. "That made me confident we could go faster [than 1.5 seconds]"
 recalls Mario.

The FFG (Austrian Research Promotion Agency) contributed funding to make this machine real, it was worked on through winter and spring of 2026 and it is indeed, way faster.

{{< gadget name="tagbase" place="bleed" machine="v2" ratio="3/2" ratio_mobile="4/3" />}}

### V3

During the summer and fall of 2026 the third version was born. Going from an easy-to-use NXP board to putting cables
directly on an ELECHOUSE PN7160 module freed up some pin conflicts for driving two motors more efficiently.
The roll was turned horizontal, the roll of tags rests on a disc and gravity handles the slack.

This is where agents really got involved. They brought in Claude Code with full access to telemetry from the machine
and it was told to improve the code. It involved changing motor speeds from 300 to 2,500Hz. Chip detection changed
from working from a timeout to detecting the RF field strength. I2C speeds brought up from 100 to 400kHz. Every change
verified with at least five rounds through a test roll of 687 chips.

Mario also rigged an old iPhone as a camera for the agent. But in the end it mostly used the telemetry to improve things.

The latest lab test at the time of writing this was successfully writing all 687 tags on the test roll in 274 seconds
which shakes out to a bit less than 0.4 seconds. No retries. 365 ms steady cycle per tag, 255 ms taken up the by the NFC write.
The manual process was 750 times slower and very error-prone.

Provisioning millions of tags still hits a bit of limitations in the physical world. It'll require more machines and
a lot of changing of rolls. The cloud backend for the machines is all Elixir and operating multiple machines and
coordinating that work is fairly straightforward in Elixir. 

Much of the machine is still 3D-printed. Making more copies of the machines is quite cheap.

{{< gadget name="tagbase" place="bleed" machine="v3" ratio="3/2" ratio_mobile="4/3" />}}

## Fast firmware updates

As he worked on the machines Mario noted that shipping updates quickly was made very easy. He wrote a simple firmware
uploading feature in the cloud backend. Drap and drop a new firmware and it streams via chunked LiveView file uploads directly
over fwup's streaming features right into the Nerves devices. Pi reboots. And it is up on the new firmware.

> “The fact that you just need ~30 lines of code and a LiveView to update the firmware of a @NervesProject-powered Raspi from your @flydotio instance is completely bonkers!”
>
> — Mario Uher, 14 Nov 2024

Once they are dealing with more machines he conceded that he might look at NervesHub.

He built another utility, a utility we've seen a few iterations of from people, which will watch the project
and ship updated code directly to the device. Just like Phoenix's CodeReloader. Mario asked if this should
be part of Nerves and this isn't the first time we've thought about it. The idea goes way back. It is a bit
tricky to make a one-size-fits-all version, and it comes with some risks, but it is very interesting.

## In summary

The Nerves device here is not the product. The Nerves device is infrastructure to make the product practically possible.
The hard work Mario put in to reverse engineer the original vendor software so that he could automate it was the most
important step. That step is as we've seen generally a lot easier since agents have really come into their own.

And Mario really underlined the importance of giving the agent access to device telemetry and performance data and a
fast loop for testing changes. The prompt can often be as simple as "improve this". Elixir and Erlang made a very capable
and featureful runtime and it is very easy to leverage for this type of highly iterative development.

It has been very enjoyable to hear another way in which Nerves has enabled a device to exist and solve a problem for a
new venture. Tagbase has been pushing millions of tags through these machines which simply would not have been possible
with the original approach.

As you've seen Mario handed us the CAD files for the machines. Here is a more interactive version. Enjoy.

{{< gadget name="tagbase" place="bleed" mode="view" machine="v3" ratio="3/2" ratio_mobile="1/1" />}}

Tagbase's work predates the release of
[Nerves MCP](https://hex.pm/packages/nerves_mcp) which makes it very easy to give your agent access to a device.
This functionality is also available through [Nerves Desktop](https://github.com/nerves-project/nerves_desktop/releases)
with convenient device discovery and so on. Since we frequently hear developers underscore their successes using agents
when developing Nerves devices we've been happy to provide better tools in that regard.

If you have notes or feedback on this piece. Reach out, we're very interested.
