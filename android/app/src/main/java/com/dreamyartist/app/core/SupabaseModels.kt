package com.dreamyartist.app.core

import kotlinx.serialization.Serializable

@Serializable
data class IdRow(val id: String? = null)

@Serializable
data class FriendshipRow(
    val id: String? = null,
    val status: String? = null,
)
