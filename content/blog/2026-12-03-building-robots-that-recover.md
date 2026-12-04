---
title: "Building robots that recover: Nerves beyond the workbench"
date: 2026-12-03T00:00:00+13:00
draft: false
description: >-
  How Nerves, NervesHub, and NervesCloud help robotics teams design application
  recovery, firmware validation, and fleet management before a robot leaves the workbench.
author: James Harton
author_image: img/authors/james-harton.jpg
role: Guest writer
---

A robot on a workbench has an unusually capable recovery system: its developer.

When a process crashes, we restart it. When an update breaks networking, we plug in a cable. When the filesystem gets into a strange state, we reflash the card.

Once that robot is working somewhere else, every one of those interventions becomes an operational dependency. Someone needs physical access, the right equipment, and enough knowledge to diagnose the problem. A small software failure can become a site visit.

This is where Nerves becomes particularly interesting for robotics. It brings application supervision, firmware recovery, and remote fleet management into a connected development model. Together with NervesHub—or its hosted service, NervesCloud—it gives a robotics team a practical foundation for designing what happens after something goes wrong.

These are questions I’m exploring while building [Beam Bots](https://github.com/beam-bots/bb), a framework for resilient robotics in Elixir. My robots are currently deployed to my desk. That makes this a useful time to design their recovery behaviour, while I’m still close enough to pull a cable and see what happens.

Consider a robot inspecting a greenhouse. It has motors, cameras, environmental sensors, and intermittent connectivity. It must tolerate failures locally, accept software updates without stranding itself, and give its maintainers enough information to understand problems remotely.

Those are several different recovery problems. Each needs an answer.

<figure>
  <img src="/img/blog/robotics-recovery-layers.png" alt="Conceptual greenhouse rover with three recovery layers: application supervision restarts a failed camera component, device firmware validation allows reversion to the previous slot, and fleet management stages updates and monitors health." width="1536" height="1024">
  <figcaption>An illustrative greenhouse robot: recovery spans the application, device, and fleet. Firmware reversion depends on system support and application policy. AI-generated illustration.</figcaption>
</figure>

A camera driver might fail while the rest of the robot is functioning normally. Restarting the entire computer would discard useful state and interrupt unrelated work.

Elixir and Erlang’s OTP supervision model lets us describe how application components should recover. Supervisors can restart an individual process or a related group, with restart limits that escalate persistent failures. The structure of the application becomes an explicit description of its recovery behaviour. [OTP supervisor documentation](https://www.erlang.org/doc/system/sup_princ.html)

For our greenhouse robot, we might isolate camera capture from environmental monitoring and remote diagnostics. A camera failure could suspend inspection and trigger recovery while leaving the device observable.

The robot-specific part still matters. A restarted camera process does not mean its images are trustworthy yet. A restarted motor controller does not mean the robot should resume its previous command. Recovery should establish fresh observations, reconcile hardware state, and require the appropriate conditions before motion resumes.

That is useful engineering work to spend time on. OTP supplies the machinery for supervision; we supply the meaning of recovery.

Software deployment introduces a different failure boundary.

With a conventional mutable Linux installation, the running system accumulates history: installed packages, configuration edits, manually copied binaries, and emergency fixes. Unless we deliberately control that history, reproducing a field failure becomes harder.

Nerves normally uses a read-only root filesystem, with persistent application data stored separately. That makes the deployed firmware a much clearer boundary for reasoning about what software a robot is running. [Nerves runtime documentation](https://nerves-runtime.hexdocs.pm/readme.html#filesystem-initialization)

The separation also creates an obligation: persistent state needs its own recovery design. Calibration, maps, and configuration must remain usable across the firmware versions we intend to support. Reverting code cannot undo an incompatible database migration.

An interrupted update and a defective update are also different problems.

Nerves provides protection against power loss during firmware updates. On systems supporting automatic revert, it can also run new firmware tentatively and return to the previous version if validation fails. Support and configuration matter: some systems automatically validate firmware, and application-aware validation must be deliberately enabled and designed. [Firmware validation and automatic revert](https://nerves-runtime.hexdocs.pm/readme.html#assisted-firmware-validation-and-automatic-revert)

For a robot, “the application started” may be a weak acceptance test.

Our greenhouse robot might need to establish communication with its motor controller, load compatible calibration, and receive fresh sensor readings before accepting a release. These checks should be possible while the robot remains stationary.

Once those conditions hold, the application can mark the firmware valid. On a supporting system, leaving it unvalidated allows a subsequent reboot to trigger reversion. A watchdog or other recovery mechanism must ensure that a hung application actually reaches that reboot. [Firmware validation API](https://nerves-runtime.hexdocs.pm/Nerves.Runtime.html#validate_firmware/1)

The checks need judgement. Requiring cloud connectivity on every startup could reject perfectly good firmware whenever the greenhouse loses internet access. Firmware acceptance and permission to move should also be separate decisions: a release can be functioning correctly while an obstacle or hardware fault prevents operation.

Nerves gives these decisions somewhere to live.

NervesHub extends that model across a fleet. It provides signed firmware delivery, deployment orchestration, remote consoles, and health monitoring. NervesCloud provides a hosted option. Staged rollouts allow a release to reach a small group before wider deployment, with approval gates and failure limits. [NervesHub documentation](https://docs.nerves-hub.org/)

For robotics, the device must also have a say in when an update happens.

An available release should not cause a robot to reboot halfway through a manoeuvre. NervesHubLink exposes callbacks that let the application defer an update and customise the reboot step. [NervesHubLink client documentation](https://nerves-hub-link.hexdocs.pm/NervesHubLink.Client.html)

For our example, an update policy could require the robot to dock, secure its actuators, and enter a maintenance state. That state should prevent new work throughout installation and reboot. Checking “am I idle?” once is insufficient if another command can start moving the robot a moment later.

Remote visibility completes the picture. NervesCloud supports custom health reports and remote IEx access. A robotics team could report sensor freshness, controller faults, battery condition, and recovery counts alongside ordinary system metrics. [NervesCloud](https://nervescloud.com/)

A robot that repeatedly recovers from the same fault may remain available while still needing attention. Making those recoveries visible helps maintainers investigate before the problem becomes a breakdown.

How does this compare with ROS 2 on Ubuntu, or a system built with Yocto?

ROS 2 provides lifecycle nodes for controlled initialisation, activation, deactivation, and error handling. Those are valuable tools, but installing ROS 2 on Ubuntu does not by itself establish a whole-device firmware recovery strategy. That remains a separate architectural responsibility. [ROS 2 managed nodes](https://design.ros2.org/articles/node_lifecycle.html)

There are strong alternatives. Ubuntu Core provides immutable, transactional deployment and rollback capabilities. Yocto systems can integrate established update frameworks such as RAUC, SWUpdate, and Mender. The work involved depends on the chosen hardware, existing integrations, and product requirements. [Ubuntu Core documentation](https://documentation.ubuntu.com/core/), [Yocto system update options](https://wiki.yoctoproject.org/wiki/System_Update)

Nerves’ appeal is how naturally these concerns fit together for an Elixir application: supervised components, firmware with an explicit identity, application-controlled acceptance, and fleet tooling that understands the device.

The remaining engineering is substantial and specific to the robot. Hardware failures, actuator behaviour during a crash, watchdog coverage, and persistent-data compatibility all need deliberate treatment. Software recovery alone cannot establish physical safety.

But the starting point changes. Early in development, we can ask what should restart, what should remain available, what makes a release acceptable, and when a robot may resume work. We can exercise those decisions by disconnecting sensors, interrupting updates, and deploying deliberately broken firmware.

The developer standing beside the workbench is part of the prototype’s recovery system. Nerves gives us the tools to start replacing that dependency before the robot leaves.
