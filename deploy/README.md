# Deploying

The site is static files in `/var/www/physics` on van, served by nginx as
`https://physics.ddns.net`. It is pushed from the workstation:

    deploy/deploy.sh -n      # what would change
    deploy/deploy.sh         # tests, then the copy

`deploy/rsync-filter` lists what is not copied. After a copy,
`https://physics.ddns.net/version.txt` says which commit is being served and since when.

And `https://physics.ddns.net/build.json` says what the site is, file by file: each with
its SHA-256, and a name for the lot (`tools/build-list.mjs`). The service worker of a
browser that has the site as an app keeps its copy by that list (`sw.js`), and takes a
deploy when it finds the list changed. `deploy.sh` makes it from what rsync says it
copies and sends it last, after the files it names; it is never in the checkout. The
same files deployed again are the same build, and no browser fetches anything for them.

## The one-time setup of the server

Each of these needs root on van. Nothing else here does.

1. A directory the login user owns and nginx (`www-data`) can read:

       sudo install -d -o tigran -g tigran -m 0755 /var/www/physics

2. The certificate, before the site that names it. `certonly`: certbot proves the name
   through the running nginx and writes nothing into its configuration, so the file in
   this directory stays the whole truth about the site. Port 80 must reach van from
   outside, as it does for the other two sites.

       sudo certbot certonly --nginx -d physics.ddns.net

   certbot's own timer renews it with the others.

3. The site:

       sudo install -m 0644 physics.ddns.net.nginx /etc/nginx/sites-available/physics.ddns.net
       sudo ln -s /etc/nginx/sites-available/physics.ddns.net /etc/nginx/sites-enabled/
       sudo nginx -t && sudo systemctl reload nginx

A later change to `physics.ddns.net.nginx` is step 3 without the `ln`.

## Checking it

    curl -sI https://physics.ddns.net/ | head -1                 # 200
    curl -sI https://physics.ddns.net/emrad/js/main.js | grep -i content-type   # javascript
    curl -s  https://physics.ddns.net/version.txt
    curl -s  https://physics.ddns.net/build.json | head -4                  # the build, its commit and time
    curl -sI https://physics.ddns.net/manifest.json | grep -i content-type  # json
    curl -s -o /dev/null -w '%{http_code}\n' https://ulib.ddns.net/      # the neighbours still answer:
    curl -s -o /dev/null -w '%{http_code}\n' https://ubsite.ddns.net/    # 200 (ubsite refuses a HEAD with 405)

And the pages themselves, in a browser, under the policy nginx really sends (it exits 1
on any error the page logs):

    CHROME_FLAGS=--use-angle=gl-egl node tools/shot.mjs "https://physics.ddns.net/emrad/?water=1" \
        --wait 3000 --eval "window.emrad.selftest()" --shot out/live.png
