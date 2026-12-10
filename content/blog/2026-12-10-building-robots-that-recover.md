---
title: "Building robots that recover: Nerves beyond the workbench"
date: 2026-12-10T00:00:00+13:00
draft: false
description: >-
  Planning for camera crashes, bad firmware, and remote updates while my robots
  are still close enough to unplug.
author: James Harton
author_image: img/authors/james-harton.jpg
role: Guest writer
---

My robots are currently deployed to my desk. If something crashes, I’m there to restart it. If I break networking, I can plug in a cable. This is convenient, but it makes it easy to overlook how much of the recovery system is me.

I’m building [Beam Bots](https://github.com/beam-bots/bb), a framework for resilient robotics in Elixir, and I want to think through some of those failures before the robots get much further away. A bug that takes a few minutes to fix at my desk could mean a site visit later.

Nerves gives me a lot to work with here: OTP supervision for the application, firmware updates with recovery support, and NervesHub for managing devices remotely. The part I still need to decide is what a robot should actually do when something fails.

Take an imaginary robot inspecting a greenhouse. It has a camera, environmental sensors, motors, and an internet connection that comes and goes. If the camera process crashes, I’d like it to stop inspecting and recover the camera while keeping the environmental sensors and remote diagnostics running. Rebooting the whole computer would interrupt those too.

<figure>
  <img src="/img/blog/robotics-recovery-layers.png" alt="Conceptual greenhouse rover with three recovery layers: application supervision restarts a failed camera component, device firmware validation allows reversion to the previous slot, and fleet management stages updates and monitors health." width="1536" height="1024">
  <figcaption>An illustrative greenhouse robot: recovery spans the application, device, and fleet. Firmware reversion depends on system support and application policy. AI-generated illustration.</figcaption>
</figure>

[OTP supervisors](https://www.erlang.org/doc/system/sup_princ.html) let me arrange processes around those dependencies. They can restart one process or a group, and escalate when failures exceed a restart limit. That gives me a way to isolate camera capture from the parts I want to keep available.

Getting a process running again is only part of the job, though. The camera needs to produce fresh images before inspection resumes. A motor controller that restarts needs to reconcile its state with the hardware; blindly resuming the last command could be dangerous. I still have to write that behaviour.

Firmware updates raise a less local problem: what if the new software boots, but can’t do its job?

Nerves normally keeps its [root filesystem read-only](https://nerves-runtime.hexdocs.pm/readme.html#filesystem-initialization), with persistent data stored separately. I can identify the firmware a robot is running without having to reconstruct a history of package installs and manual fixes. Calibration, maps, and configuration still need care. Reverting firmware won’t undo an incompatible change to the data it reads.

Nerves protects updates against interruption by power loss. On systems that support [automatic revert](https://nerves-runtime.hexdocs.pm/readme.html#assisted-firmware-validation-and-automatic-revert), new firmware can also run tentatively until the application accepts it. This needs configuration: some systems validate firmware automatically, so application-specific checks have to be deliberately enabled.

For the greenhouse robot, I’d want to hear from the motor controller, load compatible calibration, and get fresh sensor readings before accepting a release. Those checks should run while the robot is stationary. Once they pass, the application can [mark the firmware valid](https://nerves-runtime.hexdocs.pm/Nerves.Runtime.html#validate_firmware/1). If it stays unvalidated, a subsequent reboot can revert it on a supporting system. A hung application still needs a watchdog or another mechanism to get it to that reboot.

I wouldn’t require a cloud connection for acceptance. Losing internet access shouldn’t cause the robot to reject working firmware. Nor should accepting firmware grant permission to move: the software might be fine while an obstacle blocks the robot’s path.

Then there’s the timing of the update itself. I don’t want a robot to reboot halfway through a manoeuvre just because a release became available.

[NervesHub](https://docs.nerves-hub.org/) handles signed firmware delivery, remote consoles, and fleet health monitoring. It also supports staged rollouts, so a release can go to a small group before reaching the rest. [NervesCloud](https://nervescloud.com/) is the hosted option. On the device, [NervesHubLink’s client callbacks](https://nerves-hub-link.hexdocs.pm/NervesHubLink.Client.html) let the application defer an update and customise the reboot step.

For our robot, I’d use those callbacks to wait until it’s docked, its actuators are secured, and it’s in a maintenance state. That state has to prevent new work throughout installation and reboot. Checking “am I idle?” once won’t help if another command can start the motors a moment later.

I’d also want to see how often it recovers. A camera that restarts twenty times a day might keep working well enough to hide a fault. Custom health reports could include restart counts and sensor freshness alongside battery condition and controller faults. With remote IEx access, there’s a chance to investigate while the problem is happening.

These problems aren’t unique to Nerves. ROS 2 has [lifecycle nodes](https://design.ros2.org/articles/node_lifecycle.html) for managing component startup, activation, and errors, though running ROS 2 on Ubuntu still leaves whole-device firmware recovery to arrange. [Ubuntu Core](https://documentation.ubuntu.com/core/) provides transactional updates and rollback, and Yocto systems can integrate [update frameworks such as RAUC, SWUpdate, and Mender](https://wiki.yoctoproject.org/wiki/System_Update).

For me, the attraction of Nerves is that I can make these decisions in the Elixir application I’m already writing. I can choose what stays running after a camera failure, what checks accept new firmware, and when an update is allowed to interrupt work. There’s still hardware behaviour during crashes, watchdog coverage, and data compatibility to account for. None of this makes a robot physically safe on its own.

While the robots are on my desk, I can unplug sensors, interrupt updates, and try deliberately broken firmware. I want to find out which failures still need me to reach for a cable before that cable is a car journey away.
