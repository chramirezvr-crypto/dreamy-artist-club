val syntheticEmail = "${username.trim().lowercase()}@users.dreamyartist.app"
DreamySupabase.client.auth.signInWith(Email) {
    email = syntheticEmail
    password = inputPassword
}
