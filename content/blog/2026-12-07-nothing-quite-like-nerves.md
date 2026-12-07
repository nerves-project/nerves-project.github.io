---
title: "Nothing quite like Nerves"
date: 2026-12-07
draft: true
description: >-
  What would you use to get the Nerves experience in Go, Rust, Python, C or .NET? We went
  through the alternatives, on Linux and on microcontrollers, and wrote down what each one
  gives you and what it leaves out.
author: lars
---

People ask us a fair question: if I don't write Elixir, what is my Nerves? It deserves a real
answer, so we went looking. We read the docs, release pages and pricing pages of everything
that might qualify, in every ecosystem we could think of. This post is what we found, as of
December 2026.

The short version: there are good tools everywhere, and plenty of them do individual things
better than we do. We could not find another project that puts the whole thing in one box.

## What we mean by "like Nerves"

To compare anything we need a list. These are the things a Nerves project gets on day one:

- A small Linux system per board, built with Buildroot and shipped as a prebuilt artifact
- Your application and its runtime as the firmware, with no distribution underneath to manage
- One command, `mix firmware`, from project to a flashable image, cross-compiled on a laptop
- A/B updates through [fwup](https://github.com/fwup-home/fwup), with automatic rollback if
  the new firmware never validates itself
- Hardware and networking libraries in the same language as the application
- A remote shell into the running system
- [NervesHub](https://github.com/nerves-hub/nerves_hub_web), an open source fleet and update
  server you can host yourself

None of these pieces is exotic. As one person put it on the Elixir Forum, Nerves "takes a
bunch of the (one-off) decision making out of the equation". The value is that the decisions
are already made and the pieces already fit.

## The neighbours on the BEAM

The closest relatives run the same virtual machine.

**[GRiSP](https://www.grisp.org/)** is the one to know. It started as Erlang directly on the
RTEMS real-time OS, on its own hardware, and that stack is now called GRiSP Metal. The newer
[GRiSP Alloy](https://github.com/grisp/grisp_alloy) is strikingly familiar: Buildroot, erlinit
and fwup `.fw` files, with real-time Linux underneath. It also runs a Rust binary as the main
application, which is a nice touch. It is young: two supported boards, no tagged releases yet.
GRiSP.io is the vendor's fleet service.

**[Kry10](https://www.kry10.com/)** runs Elixir and Erlang on the formally verified seL4
kernel. If you need that level of assurance, nothing else here offers it. It is a commercial
product with a short hardware list, sold through a conversation.

**[AtomVM](https://atomvm.org/)** is a small BEAM for microcontrollers: ESP32, STM32, Pico.
It is a different machine with different limits, and its own docs are upfront about them. We
think of it as the answer for hardware Nerves can't reach, not as a replacement.

**[meta-erlang](https://github.com/meta-erlang/meta-erlang)** gives you Erlang and Elixir
recipes for Yocto. That is the route when your hardware vendor hands you a Yocto BSP and you
would rather not port it. You get the runtime; the rest of the list above is yours to build.

## Go has gokrazy

[gokrazy](https://gokrazy.org/) is the project we feel the most kinship with. A Linux kernel,
a Go init, your Go programs, a read-only root filesystem and nothing else. `gok update` pushes
a new image to the inactive partition over the network. It is the same idea: the application
is the appliance.

It is also scoped differently, and says so. It targets Raspberry Pis and a few x86 machines.
Programs must build without cgo, because there is no C userland at all. We could not find a
documented validate-or-revert flow for updates, and the fleet server, GUS, is marked work in
progress and has not moved since late 2024. For a handful of Go appliances at home or in a
lab it looks lovely. It does not aim to be a product platform.

## Rust, Python, JavaScript and .NET on Linux

Here we came up empty, and we think there is a reason.

For **Rust** we found init experiments and nothing that builds images or handles updates. A
Rust service is one static binary. There is no runtime to package, so there is less for a
framework to do, and Rust teams reach for Yocto or Buildroot plus a generic updater. The
interesting Rust-written project is [Rugix](https://rugix.org/), which we get to below, and it
is deliberately language-agnostic.

**.NET** has good hardware libraries in [dotnet/iot](https://github.com/dotnet/iot) and runs
well in containers on platforms like Torizon. The whole-product .NET option, Meadow, lives on
microcontrollers.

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
