package com.dreamyartist.app.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class ProfileDto(
    val id: String,
    val username: String,
    @SerialName("display_name") val displayName: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("banner_url") val bannerUrl: String? = null,
    @SerialName("banner_blur") val bannerBlur: Int? = 1,
    val bio: String? = null,
    val totems: Int = 0,
)

@Serializable
data class MoorePostDto(
    val id: String,
    @SerialName("user_id") val userId: String? = null,
    val title: String? = null,
    val caption: String? = null,
    val description: String? = null,
    @SerialName("image_url") val imageUrl: String? = null,
    @SerialName("media_url") val mediaUrl: String? = null,
) {
    val mediaSrc: String? get() = imageUrl ?: mediaUrl
    val bodyText: String get() = (description ?: caption ?: "").trim()
}
