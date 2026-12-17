FROM composer:2.8 AS vendor
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-interaction --no-progress --prefer-dist --classmap-authoritative --no-scripts

FROM php:8.3-fpm-alpine3.25
RUN apk upgrade --no-cache \
    && apk add --no-cache icu-libs libpq libzip libpng libjpeg-turbo freetype \
    && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS icu-dev postgresql-dev libzip-dev libpng-dev libjpeg-turbo-dev freetype-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install bcmath gd intl opcache pcntl pdo_pgsql zip \
    && pecl install redis-6.3.0 \
    && docker-php-ext-enable redis opcache \
    && apk del .build-deps \
    && apk upgrade --no-cache \
    && rm -f /usr/local/lib/php/extensions/*/pdo_sqlite.so /usr/local/lib/php/extensions/*/sqlite3.so \
    && apk del --purge --no-cache sqlite-libs || true \
    && awk 'BEGIN { RS = ""; ORS = "\n\n" } $0 !~ /(^|\n)P:sqlite-libs(\n|$)/' /lib/apk/db/installed > /tmp/apk-installed \
    && cat /tmp/apk-installed > /lib/apk/db/installed \
    && rm -f /lib/libsqlite3.so* /usr/lib/libsqlite3.so*
WORKDIR /app
COPY --from=vendor /usr/bin/composer /usr/bin/composer
COPY --from=vendor /app/vendor vendor
COPY . .
COPY docker/production.ini /usr/local/etc/php/conf.d/zz-production.ini
COPY docker/www.conf /usr/local/etc/php-fpm.d/zz-production.conf
ENV LOG_CHANNEL=stderr
RUN composer dump-autoload --no-dev --classmap-authoritative --no-scripts \
    && mkdir -p storage/logs storage/framework/cache storage/framework/sessions storage/framework/views bootstrap/cache \
    && php artisan package:discover --ansi \
    && chown -R www-data:www-data storage bootstrap/cache
USER root
EXPOSE 9000
STOPSIGNAL SIGTERM
CMD ["php-fpm", "-F"]
