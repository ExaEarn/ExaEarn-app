FROM docker.io/library/php:8.3-fpm-alpine@sha256:2034c02a428d1d63db405617ee61a5c2d8562fbecd4b05782c6324c87f2d2939

RUN apk upgrade --no-cache \
    && apk add --no-cache sqlite-libs \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS sqlite-dev \
    && docker-php-ext-install pdo_sqlite \
    && apk del .build-deps \
    && mkdir -p /var/lib/custody \
    && chown -R www-data:www-data /var/lib/custody

WORKDIR /srv/custody
COPY --chown=www-data:www-data src src
COPY --chown=www-data:www-data public public
COPY --chown=www-data:www-data bin bin
USER www-data
ENV CUSTODY_CLOCK_SKEW_SECONDS=30
EXPOSE 9000
STOPSIGNAL SIGQUIT
CMD ["php-fpm", "-F"]
