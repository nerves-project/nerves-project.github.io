---
title: "Nothing quite like Nerves"
date: 2026-12-14
draft: false
description: >-
  What other frameworks like Nerves are there in other ecosystems? This has
  been a thought of mine for a while so I went spelunking. 
author: lars
---

A brief diversion on web frameworks. Phoenix is not Rails. It doesn't try to be.
It tries to be less but better. Ash is not Rails either. It tries to be more.
I came up on Django in Python and Ash is the best replacement for it and I way
prefer it to the messiness I've experienced when growing Django apps. But these
frameworks approach the same problem at similar levels of abstraction.

I'll admit my priors. I suffer from BEAM exceptionalism. The fact that something
runs on the BEAM and lets me do Elixir means I'm very unlikely to look for other
options. This doesn't mean that Elixir is the best tool for every job and I think
it is reasonable for people to go "Hey, if I want to build an embedded device in
Node or Python, what do I pick?" and the answers to that are a lot less clear
than I would have expected.

Disclosure: The landscape in this post was researched with LLMs. I simply don't
know the whole world of embedded software development. Every word is hand-written
and I've double-checked my claims because I'm trying to provide actual
information here. Without mechanical assistance I wouldn't have bothered to pull
half as many other projects.

In summary: There is nothing quite like Nerves out there which I find genuinely
surprising. Then again with the amount of work put into maintaining Nerves over
many years, perhaps it is less surprising. But there are many things out there and
some of them are quite interesting.

Let's go.

## What is in Nerves

Trying to summarize what Nerves is and does can be a smidge challenging but it
gives us something to check other projects against and it gives shape to the
comparison so let's try to bullet it.

- A project oriented towards IoT-style smart devices, focusing on Linux-level boards.
- Lean OS layer. Not a full server or desktop Linux as the foundation. Less
  surface area, less complexity.
- Tooling for assembling a firmware image with your application that can be
  flashed to boards.
- Tooling for cross-compilation of native code.
- Actively guiding towards best practices: A/B updates, read-only root
  filesystem, minimize writing to storage for logs, etc.
- Libraries for controlling important hardware, like networking, from your language
  of choice.
- Remote shells and easy operating of the device at runtime.
- Development convenience against a running device: console, easily ship updates.
- Over-the-Air (OTA) update story: fwup laid the ground-work and
  [NervesHub](https://github.com/nerves-hub/) brings the full story.
- Open source

I won't checklist all of these for every option because it'll be pretty tedious.
I'll rather state what's there and compare/contrast.

## Others in the BEAM ecosystem

We have neighbours in embedding the BEAM and that's delightful. They have good taste.
Frank Hunleth who started Nerves was originally doing Nerves in Erlang but found more
collaborators in Elixir and shifted the project there. But Erlang has a long history
on constrained devices.

**[GRiSP](https://www.grisp.org/)** is the first that should be mentioned.
Peer Stritzinger is a wild man. He and his team have done some very cool and ambitious
stuff with GRiSP Metal (the original GRiSP effort) which runs the BEAM on top of RTEMS,
a real-time OS, talk about lean OS. Essentially no OS. Coupled with the FreeBSD network
stack. They also offer some flavors that are closer to Nerves' choice of using Buildroot
for easy compatibility. GRiSP Alloy is the Buildroot variant and I believe they've tooled
up for Yocto in case anyone needs it as well with GRiSP Forge.

Ready to go board selection is smaller than Nerves but credit on starting with their own
board. The GRiSP 2 is quite neat. They've also done awesome work on cramming the BEAM into
minimal memory to run it on their as yet unreleased GRiSP Nano board. Alloy uses fwup and
erlinit very similarly to Nerves. Cross-compilation, A/B partitions, SquashFS, separate data
partition.

Less of a library ecosystem than in Nerves. GRiSP Metal is more built out there with
different trade-offs.

Ready to go OTA tooling with [GRiSP.io](https://grisp.io) which I believe is proprietary.
GRiSP seems technically solid. I think the biggest challenge using the ecosystem is the
limited available experience, documentation and answers to questions available online.
It has been used in serious deployments but has not seen as much use by enthusiasts so
the public footprint is quite small.

**[Kry10](https://www.kry10.com/)** is possibly the most interesting. It is also the least
relevant if you are kicking tires. It runs the BEAM right on top of the formally verified
seL4 kernel. Critical infrastructure and defense are the most likely customers. Commercial
product, call for pricing. It is incredibly cool but not a first step for most of us.

**[AtomVM](https://atomvm.org/)** is a very ambitious re-implementation of an Erlang VM
with a focus on memory efficiency. They've managed to run Erlang in 400 kB of memory. That's
wild. We shipped badges for Goatmire that were running AtomVM and it was awesome. It can do
a lot. You can run Elixir as well. There is a lot of neat tooling, the hardware support 
covers a decent set of devices. It is more limited and slower than the BEAM itself for
obvious reasons.

I consider it a very valuable complement to Nerves devices. If your IoT Gateway runs Nerves
maybe your sensors run AtomVM. But it depends. AtomVM is heavy for an MCU project. But it
also makes for a very resilient device. It doesn't make a ton of sense to directly compare
to Nerves.

**[meta-erlang](https://github.com/meta-erlang/meta-erlang)** is a Yocto layer that gives
you Erlang and/or Elixir. There is also meta-fwup and I believe there is a layer for
NervesHubLink. This may be the path if you are dealing with a vendor that only ships and
supports Yocto and you want to run the BEAM. It is not as fully tooled up a BEAM experience.
Yocto is a massive ecosystem and tackles everything under the sun. I've also heard a lot
of embedded Linux devs complain bitterly about the experience of working with it. I should
try it.

Everything in the comparison is available to you. You could totally set up a Yocto build
to match a Nerves device essentially 1:1. But you get all the parts and assembling and
making decisions is a lot on you.

## Go

[gokrazy](https://gokrazy.org/) of course builds on Go. And Go's runtime functionality in
terms of preemptive multitasking, concurrency and parallelism feels very comforting. Go
is not a highly expressive programming language to the extent Elixir is. It is a fair bit
more explicit. But that's mostly a matter of taste.

Gokrazy seems to match the intent of Nerves quite closely. A small Linux, support for some
common boards, some libraries to control the running system with updates, DHCP, NTP.

There is very little C. No cross-compilation toolchains because all the userland bits that
are part of gokrazy are in Go. No cgo. Some statically compiled C binaries are thrown in 
for necessary bits.

It seems like a cool and opinionated project but not widely used. If I was in the gopher
spaces maybe I'd have heard more noise though so that could be silos hiding the signal.
Maintainer has [stated in an issue](https://github.com/gokrazy/gokrazy/issues/89#issuecomment-2550547689) in the past that he is not aware of any production uses of the framework.

## Rust, Python, JavaScript and .NET

Everyone would ask about Rust. [Rugix](https://rugix.org/) comes up but is not for shipping
Rust specifically. We'll return to it.

[Embassy](https://embassy.dev/) is the embedded Rust project I've heard of the most and it
is fundamentally targeted at microcontrollers/MCUs. Apparently there is also
[RTIC](https://github.com/rtic-rs/rtic), [Tock](https://github.com/tock/tock) and Oxide's
famed [Hubris](https://github.com/oxidecomputer/hubris).

Also [Ariel OS](https://github.com/ariel-os/ariel-os) which seems to layer more things on top
of Embassy.

There are absolutely shops shipping embedded Linux systems and building their apps in Rust.
One can only assume they build those on top of Buildroot, Yocto or Rugix. Or just slap them
on an everyday OS image and call it a day. That last approach is what I call "a mistake".

So microcontrollers are well covered. Nothing quite like Nerves for the larger devices that
I can find.

### .NET

With good libraries for wrangling hardware like [dotnet/iot](https://github.com/dotnet/iot)
one would expect some more frameworks.
Supposedly people would ship it on a Buildroot, Yocto or similar. Apparently the hardware
vendor Toradex is pushing their Torizon platform a fair bit in the .NET ecosystem.

### Python

Extremely common as glue or even the entire system simply by virtue of being the Raspberry
Pi language. Also a common scripting language for people who develop in C/C++ so it gets in
everywhere. I've seen a fair number that just ship Raspberry Pi OS (formerly Raspbian) and
then yolo some update mechanisms on apt and call it good. It is a shaky foundation, it no
make me happy. It can totally work for a decent amount of time.

There is also a lot of Python on Yocto, Buildroot, in containers on Balena and whatnot.
People do all sorts of things.

For MCUs there is of course MicroPython which seems quite popular.

### JavaScript

In JavaScript (Node, Deno, Bun, whatever) there isn't anything obvious that I could find. The thing that comes up is [Node-RED](https://nodered.org/). That is an application runtime rather than an embedded framework. It still needs to sit on top of something. It pretty much cares about the stuff that Nerves doesn't engage with. Interestingly there is also [Erlang RED](https://github.com/gorenje/erlang-red) which supports Elixir and does the Node-RED thing on the runtime I'm partial to. People should try it on Nerves and tell us how it is.

## Re-assemble the wheel

There are answers to most things that Nerves does. They are separate and people have spent whole careers assembling them in various ways, over and over. Building experience with various tools and trade-offs. This is how most embedded Linux systems are developed. From parts:

### The System

[Buildroot](https://buildroot.org/) is what Nerves uses and many others do as well. The leaner Linux system build tool.

[Yocto](https://www.yoctoproject.org/), popular in automotive and other controlled environments, heavily backed and from many reports a bit heavy in general. The somewhat heavy abstractions also give very granular builds and it is, I have heard argued, easier to operate at a scale of many configurations of devices. Which I imagine could be true.

We know that Schneider Electric has built some Nerves devices on an unofficial `nerves_system_yocto` and Nerves 2.x would make that type of variant even easier to do. But I digress.

### Updates

[SWUpdate](https://swupdate.org/) seems to be the OG of the bunch with Kconfig (matching Linux, Buildroot, U-Boot) for configuring the build. Very open-ended, it can do all variants essentially.

[RAUC](https://rauc.io/) is the more modern and opinionated sibling and not unfamiliar if you've used fwup though they make some different choices. Requires firmware signing.

Both of these assume they'll be backed by [Eclipse hawkBit](https://eclipse.dev/hawkbit/), [Mender](https://mender.io/) or something custom.

Me being one of the people running a product based on the open source [NervesHub](https://github.com/nerves-hub) it stings a bit to generalize but big picture Mender provides the same fundamental service to devices. And it is open source. It takes a bit to run though, expects Kubernetes and ~12 containers, MongoDB, NATS and a bucket. I prefer our footprint of a single container, Postgres, optional bucket and Clickhouse.

I read that [hawkBit deprecated their UI](https://github.com/eclipse-hawkbit/hawkbit/blob/304495ae2/docs/content/blog/2023-10-22-vaadin8_ui_discontinuation.md) in a blog post that has gone unpublished on the new website I think. Couldn't find the proper link. hawkBit is solid maintained software to my knowledge but I suppose headless for now.

While I prefer our choices and situation over in NervesHub and with the hosted [NervesCloud](https://nervescloud.com), they've been in this longer than we. I respect the effort of maintaining these projects that are heavily relied on for important things. They both predate 2016.

### Other

[Rugix](https://rugix.org/) is slightly different. It builds you a Debian or Alpine image for the base. It seems to cover similar ground with a somewhat different approach. Updates are handled by Rugix Ctrl. Image builds are done by Rugix Bakery. Rugix Admin provides a web UI on the device. Read-only filesystem, A/B updates. Init is based on systemd. It supports a variety of base layers: Debian, Alpine, Yokto Poky. An optional apps feature for running containers. Board support is essentially RPi boards and generic EFI from an early read. This is probably the closest to Nerves in terms of scope.

## Commercial platforms

There are tons of them. Balena runs containers for you, Ubuntu Core is a bet on Snaps for IoT, Torizon is a board vendor special, FoundriesFactory got picked up by Qualcomm. Usually they slap stuff down on top of Yocto because it is becoming the case that no-one gets fired for picking Yocto I suppose.

## Microcontrollers

To people actively working in embedded it is usually fairly clear when a microcontroller is more appropriate versus a board that can run a Linux and consequently is a likely fit for Nerves. And as the Linux boards get ever more powerful so do the MCUs so they have started wrestling on the same turf.

There are a lot of options for microcontrollers. I've touched on some, like Embassy previously.

**[Toit](https://toit.io/)** is another.

**[Zephyr](https://zephyrproject.org/) with MCUboot** is kind of the thing to beat in the space. It is in C so Embassy is probably making a mark with the people who demand Rust.

## Nothing quite like Nerves?

The goal of Nerves is to get you to the BEAM. Because once your code is running on the BEAM it is very likely you'll have fewer problems. Rather than being just a preference for a language it is very much a matter of wanting the runtime behaviours and featureset. Heck, Elixir was born because José wanted a better runtime essentially.

It is interesting that very few projects exist that maintain the kind of board footprint of Nerves and also the relatively high level of tooling and opinions on top. I suppose at a certain point you either simplify and edit down or you go fully general and modular like Yocto. Yocto can argue it has everything Nerves does. Except strong opinions. Or, according to a friend, a fast development cycle.

This is a throughline in successful parts of the BEAM ecosystem. Elixir holds a tension between the Functional Programming, Type system purists and the Rails productivity hustlers. It is not an obvious line to hold. Same with the Phoenix web framework. Same with the Ash application framework. Trying to hit just right rather than going fully general or fully pure.

And maintaining that tension of design. Maintaining the software itself. Maintaining community interest. Maintaining the trust that people place in the ecosystem so that people willingly ship products with it. It is all hard-fought, generally not very exciting, maintenance work.

Every one of these open source projects has put tremendous effort into trying to make a tool for better devices. Which of them I like or not is just opinions and not very important. The fact that people do this and share it is fantastic.

If a project you care about was not represented well here, please write [to me](mailto:lars@underjord.io) or reach out on any other channel I attend. Happy to correct any mistakes and add other people's nuances. If none of these are quite like Nerves it trivially follows that Nerves is not quite like theirs either.

(hold for "Awwww" from the in-studio audience, roll credits)

Thanks for reading this organically typed missive.
