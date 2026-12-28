# Security policy

## Reporting a vulnerability

Please do not report a security problem in a public issue, discussion or pull request: those are visible to everyone
before a fix exists.

Report it through GitHub's private vulnerability reporting instead: on this repository's page, open the **Security and
quality** tab (on some pages it is called **Security**) and choose **Report a vulnerability**. Only you and the maintainers of
this repository see the report. When a fix ships, the report can become a published security advisory. GitHub describes the
steps in [Privately reporting a security
vulnerability](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability).

## What helps us

- what an attacker gains, and under which conditions;
- the smallest steps that show it;
- the commit or release you tested, and the kernel and distribution of the computer it ran on;
- whether the problem is already known anywhere in public.

## Scope

This repository: a way out of the closed box, a limit of a step that does not hold, a system call the filter lets
through although it is listed as refused, a test that is green although the wall it is about does not hold, a sentence
here that promises more than the code does, and a step of a guide that asks for more rights than it says. What the box
is known not to close stands in `docs/walls.md`, section 1; a way to close one of those is welcome too. A problem in
bubblewrap, Firecracker, the Linux kernel or another third party's work goes to its maintainers; tell us as well if a
wall here is affected.

## Supported versions

No release has been published yet. Until there is a first one, security fixes go into the `main` branch; after that they go
into the latest release.
