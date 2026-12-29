CREATE TABLE sites (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    feed_url        text        NOT NULL UNIQUE,
    title           text        NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    deleted_at      timestamptz,
    last_fetched_at timestamptz,
    last_item_at    timestamptz,
    last_error      text        NOT NULL DEFAULT ''
);

CREATE TABLE site_tags (
    site_id bigint NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
    tag     text   NOT NULL,
    PRIMARY KEY (site_id, tag)
);
CREATE INDEX site_tags_tag_idx ON site_tags (tag);

CREATE TABLE articles (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    site_id      bigint      NOT NULL REFERENCES sites (id) ON DELETE CASCADE,
    guid         text        NOT NULL,
    url          text        NOT NULL,
    title        text        NOT NULL,
    excerpt      text        NOT NULL DEFAULT '',
    published_at timestamptz NOT NULL,
    read_at      timestamptz,
    UNIQUE (site_id, guid)
);
CREATE INDEX articles_feed_idx ON articles (published_at DESC, id DESC);
CREATE INDEX articles_site_idx ON articles (site_id, published_at DESC, id DESC);
CREATE INDEX articles_unread_idx ON articles (site_id) WHERE read_at IS NULL;
