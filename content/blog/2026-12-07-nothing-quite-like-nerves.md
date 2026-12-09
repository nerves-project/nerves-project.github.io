---
title: "Nothing quite like Nerves"
date: 2026-12-09
draft: true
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
Node or Python. What do I pick?" and the answers to that are a lot less clear
than I would have expected.

Disclosure: The landscape in this post was researched with LLMs. I simply don't
know the whole world of embedded software development. Every word is hand-written
and I've double-checked my claims because I'm trying to provide actual
information here. Without mechanical assistance I wouldn't have bothered to pull
half as many other projects.

In summary: There is nothing quite like Nerves out there which I find genuinely
surprising. Then again with the amount of work put into maintaining Nerves over
many years, perhaps it is less surprising. But there are many things ou there and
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
- Remote shells and easy operating of device at runtime.
- Development convenience against running device: console, easily ship updates.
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
a real-time OS, talk about Lean OS. Essentially no OS. Coupled with the FreeBSD network
stack. They also offer some flavors that are closer to Nerves' choice of using Buildroot
for easy compatibility. GRiSP Alloy is the buildroot variant and I believe they've tooled
up for Yocto in case anyone needs it as well with GRiSP Forge.

Ready to go board selection is smaller than Nerves but credit on starting with their own
board. The GRiSP 2 is quite neat. They've also done awesome work on cramming the BEAM into
minimal memory to run it on their yet unreleased GRiSP Nano board. Alloy uses fwup and
erlinit very similarly to Nerves. Cross-compilation, A/B partitions, SquashFS, separate data
partition.

Less of a library ecosystem than in Nerves. GRiSP Metal is more built out there with
different trade-offs.

Ready to go OTA tooling with [GRiSP.io](https://grisp.io) which I believe is proprietary.
GRiSP seems technically solid. I think the biggest challenge using the ecosystem is the
limited available experience, documentation and answers to questions available online.
It has been used in serious deployments but has not seen as much use by enthusiasts so
the public footprint is quite small.

**[Kry10](https://www.kry10.com/)** is possible the most interesting. It is also the least
relevant if you are kicking tires. It runs the BEAM right on top of the formally verified
seL4 kernel. Critical infrastructure and defense are the most likely customers. Commercial
product, call for pricing. It is incredibly cool but not a first step for most of us.

**[AtomVM](https://atomvm.org/)** is a very ambitious re-implementation of an Erlang VM
with a focus on memory efficiency. They've managed to run Erlang in 400Kb of memory. That's
wild. We shipped badges for Goatmire that were running AtomVM and it was awesome. It can do
a lot. You can run Elixir as well. There is a lot of neat tooling, the hardware support 
covers a decent set of devices. It is more limited and slower than the BEAM itself for
obvious reasons.

I consider it a very valuable complement to Nerves devices. If your IoT Gateway runs Nerves
maybe your sensors run AtomVM. But it depends. AtomVM is heavy for an MCU project. But is
also makes for a very resilient device. It doesn't make a ton of sense to directly compare
to Nerves.

**[meta-erlang](https://github.com/meta-erlang/meta-erlang)** is a Yocto layer that gives
you Erlang and/or Elixir. There is also meta-fwup and I believe there is a layer for
NervesHubLink. This may be the path if you are dealing with a vendor that only ships and
supports Yocto and you want to run the BEAM. It is not as fully tooled up BEAM experience.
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
Maintainer has stated in an issue that there are no known production uses.

## Rust, Python, JavaScript and .NET

Everyone would ask about Rust. [Rugix](https://rugix.org/) comes up but is not for shipping
Rust specifically. We'll return to it.

[Embassy](https://embassy.dev/) is the embedded Rust project I've heard of the most and it
is fundamentally targeted at microcontrollers/MCUs. Apparently there is also
[RTIC](https://github.com/rtic-rs/rtic), [Tock](https://github.com/tock/tock) and Oxide's
famed [Hubris](https://github.com/oxidecomputer/hubris).

Also [Ariel OS](https://github.com/ariel-os/ariel-os) which seems to layer more things on top
of Embassy.

There are absolutely shops shipping embedded Linux system and building their apps in Rust.
One can only assume they build those on top of Buildroot, Yocto or Ruix. Or just slap them
on an everyday OS image and call it a day. That last approach is what I call "a mistake".

So microcontrollers are well covered. Nothing quite like Nerves for the larger devices that
I can find.

### .NET

With good libraries for wrangling hardware like [dotnet/iot](https://github.com/dotnet/iot).
Supposedly people would ship it on a Buildroot, Yocto or similar. Apparently the hardware
vendor Toradex is pushing their Torizon platform a fair bit in the .NET ecosystem.

### Python

Extremely common as glue or even the entire system simply by virtue of being the Raspberry
Pi language. Also a common scripting language for people who develop in C/C++ so it gets in
everywhere. I've seen a fair number that just ship Raspberry Pi OS (formerly Raspbian) and
then yolo some update mechanisms on apt and call it good. It is a shaky foundation, it no
make me happy. It can totally work for a decent amount of time.

There are also a lot of Python on Yocto, Buildroot, in containers on Balena and whatnot.
People do all sorts of things.

For MCUs there is of course MicroPython which seems quite popular.




For **Python** and **JavaScript** we found no maintained project that turns an application
into a complete Linux firmware. Those teams ship containers on one of the platforms further
down.

## Build it yourself

This is what most of the embedded Linux world does, and the parts are in good shape. Each
Nerves piece has a well-maintained counterpart:

- **The system:** [Buildroot](https://buildroot.org/), which Nerves systems are built on, or
  [Yocto](https://www.yoctoproject.org/). Buildroot now has a three-year LTS with SBOM and CVE
  tooling. Yocto 6.0 is the current LTS, supported to 2030.
- **The updater:** [RAUC](https://rauc.io/), [SWUpdate](https://swupdate.org/), the
  [Mender](https://mender.io/) client or Rugix Ctrl. All do A/B updates with rollback and
  signing. fwup itself is not tied to Elixir either, and ships as deb and rpm packages.
- **The server:** [Eclipse hawkBit](https://eclipse.dev/hawkbit/), which reached 1.0 this
  year, or the open source Mender server.

[Rugix](https://rugix.org/) deserves its own mention. It pairs an update engine with an image
builder for Debian and Alpine, and it is the most serious attempt we saw at making this route
feel like one tool.

What you take on is the integration: boot confirmation, the glue between updater and server,
provisioning, the console. That is real work, and teams do it successfully every day. It is
also where Nerves is weakest in return. One team on the forum chose an Erlang release on their
vendor's Yocto image because maintaining Nerves systems for several custom boards was "just
not feasible" for them. Board support is the honest cost of our approach.

## Buy a platform

If you want the decisions made for you in any language, there are platforms for that. Most
share a recipe: a Yocto-based host OS, an atomic update layer, and your application in
containers.

- **[balena](https://www.balena.io/)** is the most established, and the quickest way to get a
  Python or Node app onto a fleet.
- **[Ubuntu Core](https://ubuntu.com/core)** packages everything as snaps, with very long
  support windows.
- **[Torizon](https://www.torizon.io/)** comes from Toradex and is strongest on their modules.
- **[FoundriesFactory](https://foundries.io/)** is now part of Qualcomm.
- **[Mender](https://mender.io/)** and **[qbee](https://qbee.io/)** take another approach: an
  agent on whatever Linux you already build.
- **[Avocado OS](https://www.peridio.com/)** from Peridio reached 1.0 in July. Peridio took in
  the users of the original hosted NervesHub in 2022, and Avocado reads like a
  language-agnostic take on similar ideas: an immutable Yocto image, applications as system
  extensions or containers, A/B rollback and a fleet service.

Language freedom has a price. balena and Ubuntu Core both name 512 MB of RAM as the practical
floor, and most of these services cost money past a small free tier. We did not find a
measured side-by-side of image size, memory or boot time against a Nerves firmware, and we
would like to see one. If you have run that comparison, tell us.

## Below Linux

Some people who ask "what is my Nerves" end up on a microcontroller. A few things there share
the spirit.

**[Toit](https://toit.io/)** is the closest technical match we found anywhere: a high-level
language, live reload with Jaguar and fleet rollouts with Artemis, which you can host
yourself. It is ESP32 only, and it is now maintained by volunteers.

**[Particle](https://www.particle.io/)** is the closest commercial match: hardware, OS,
connectivity, updates and a console as one product, in C++. Digi bought it in January.

**[Zephyr](https://zephyrproject.org/) with MCUboot** is the durable open foundation for C,
with a list of update services that plug into it. **ESP-IDF** does the same for Espressif
chips. Rust's [Embassy](https://embassy.dev/) has a solid A/B bootloader as a library.
MicroPython has the nicest REPL on small hardware. TinyGo has no update story yet.

No project plays the NervesHub role down here. Fleet services attach to the bootloader
instead.

## Why it is hard to copy

Going through all of this left us with a theory.

Nerves works as a bundle because the BEAM is worth bundling. It gives us a runtime to make
into the firmware, a supervision tree that can stand in for an init system, and a shell worth
exposing through a fleet server. A language that compiles to a static binary gets much less
out of that packaging, so its community builds general tools instead. That is a reasonable
outcome, not a failing.

Two other things stood out. Device clouds are being bought by larger companies: Foundries by
Qualcomm, Memfault by Nordic, Golioth by Canonical, Particle by Digi. And the EU Cyber
Resilience Act is making signed updates and SBOMs something every device maker has to think
about. Both make us value the parts you can host and inspect yourself, whichever stack you
pick.

## So, what should you use?

If the BEAM is on the table, we are biased, and we still think the answer is Nerves, with
GRiSP worth a look for real-time work. If you write Go for a few Raspberry Pis, try gokrazy.
If you want full control and have the time, Buildroot or Yocto with RAUC, SWUpdate or Rugix is
a proven path. If you want any language and can afford the memory and the subscription, the
container platforms deliver. On a microcontroller, start from Zephyr or ESP-IDF, and try Toit
if it fits your hardware.

We went looking for our twin and did not find one. We found a lot of neighbours doing good
work, and a few ideas we would like to borrow.

If we got something wrong about your project, [tell us](/community/) and we will fix it.
