# The game as a static site: a pinned nitro release on distroless, serving the
# stamped copy of the site that `make release` builds. See "Hosting" in
# DESIGN-DECISIONS.md.
FROM golang:1.27 AS build

# The nitro release the site runs. To move to a newer nitro, bump this tag.
ARG NITRO_VERSION=v0.0.4
# go install pkg@version resolves through the module proxy, outside any main
# module, so this step needs no checkout. CGO_ENABLED=0 keeps the binary
# static for the distroless base.
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go install -trimpath -ldflags='-s -w' \
      github.com/hammondus/nitro@${NITRO_VERSION}

# The same target that builds a release on the Mac: copy the servable files
# into dist/site/, then stamp sw.js with their hash and list.
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/root/.cache/go-build \
    make release

FROM gcr.io/distroless/static-debian13:nonroot
COPY --from=build /go/bin/nitro /nitro
COPY --from=build /src/dist/site /site
EXPOSE 8080
# The binary probes itself: distroless has no shell and no curl. The probe
# reads the listen address from the same flags as the server.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["/nitro", "-addr", ":8080", "-root", "/site", "-healthcheck"]
ENTRYPOINT ["/nitro"]
CMD ["-addr", ":8080", "-root", "/site"]
